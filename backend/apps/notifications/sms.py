"""
The single place the ERP sends text messages from (Onfon Media, Kenya).

Like send_email(), these functions NEVER raise: an SMS gateway that is down, out of credit or misconfigured must not
undo a sale or a leave decision. Every attempt is written to SmsLog (Django admin -> Sms logs).

Settings (all from .env): SMS_MODE ("live" sends, "console" only logs), ONFON_CLIENT_ID, ONFON_API_KEY,
ONFON_SENDER_ID, ONFON_API_URL (optional).
"""
import logging
import re

import requests
from django.conf import settings

from .models import SmsLog

logger = logging.getLogger(__name__)
CHUNK = 100  # numbers per request to Onfon
TIMEOUT = 20


def normalize_phone(raw) -> str | None:
    """Kenyan mobile numbers in any common spelling -> 2547XXXXXXXX / 2541XXXXXXXX. None if it is not one."""
    digits = re.sub(r"[^\d]", "", raw or "")
    if digits.startswith("00"):
        digits = digits[2:]
    if len(digits) == 12 and digits.startswith("254"):
        number = digits
    elif len(digits) == 10 and digits.startswith("0"):
        number = "254" + digits[1:]
    elif len(digits) == 9:
        number = "254" + digits
    else:
        return None
    return number if number[3] in "17" else None


def opt_out_text() -> str:
    custom = getattr(settings, "SMS_OPT_OUT_TEXT", "")
    if custom:
        return custom
    phone = getattr(settings, "COMPANY_PHONE", "")
    return f"To opt out call {phone}" if phone else "To opt out contact us"


def _log(**fields):
    try:
        SmsLog.objects.create(**{k: (v[:700] if isinstance(v, str) else v) for k, v in fields.items()})
    except Exception:  # noqa: BLE001 - logging must never be the thing that breaks a request
        logger.exception("Could not write SmsLog")


def _config_problem() -> str:
    missing = [n for n in ("ONFON_CLIENT_ID", "ONFON_API_KEY") if not getattr(settings, n, "")]
    return f"SMS is not set up: add {', '.join(missing)} to .env." if missing else ""


def _call_onfon(messages: list[tuple[str, str]]) -> dict:
    """messages = [(2547..., text)]. Returns {number: (ok, provider_id, error)}. Raises on transport/parse errors."""
    payload = {
        "ApiKey": settings.ONFON_API_KEY,
        "ClientId": settings.ONFON_CLIENT_ID,
        "IsUnicode": any(not t.isascii() for _, t in messages),
        "IsFlash": False,
        "MessageParameters": [{"Number": n, "Text": t} for n, t in messages],
    }
    sender = getattr(settings, "ONFON_SENDER_ID", "")
    if sender:
        payload["SenderId"] = sender
    url = getattr(settings, "ONFON_API_URL", "") or "https://api.onfonmedia.co.ke/v1/sms/SendBulkSMS"
    resp = requests.post(url, json=payload, headers={"Content-Type": "application/json", "AccessKey": settings.ONFON_API_KEY},
                         timeout=TIMEOUT)
    snippet = (resp.text or "")[:300]
    try:
        body = resp.json()
    except ValueError:
        raise RuntimeError(f"HTTP {resp.status_code}, not JSON: {snippet}") from None
    if str(body.get("ErrorCode", "")) not in ("0", "0.0"):
        why = body.get("ErrorDescription") or snippet
        raise RuntimeError(f"Onfon refused the request (code {body.get('ErrorCode')}): {why}")
    per = {}
    for item in body.get("Data") or []:
        num = normalize_phone(str(item.get("MobileNumber", ""))) or str(item.get("MobileNumber", ""))
        code = str(item.get("MessageErrorCode", "0") or "0")
        if code not in ("0", "0.0"):
            per[num] = (False, "", f"{item.get('MessageErrorDescription') or 'Rejected'} (code {code})")
        else:
            per[num] = (True, str(item.get("MessageId", "")), "")
    return per


def send_sms_many(*, kind: str, items: list[tuple[str, str]]) -> list[bool]:
    """
    items = [(raw phone, text), ...]. Returns one bool per item, in order: True only if Onfon accepted that message
    (or SMS_MODE is "console"). Bad numbers and empty texts are logged as SKIPPED and never sent.
    """
    results = [False] * len(items)
    ready = []  # (index, number, text)
    for i, (raw, text) in enumerate(items):
        text = (text or "").strip()
        number = normalize_phone(raw)
        if not number or not text:
            _log(kind=kind, to=(raw or "")[:30], text=text, status=SmsLog.Status.SKIPPED,
                 error="No valid Kenyan mobile number." if not number else "Empty message.")
            continue
        ready.append((i, number, text))
    if not ready:
        return results
    if getattr(settings, "SMS_MODE", "live") == "console":
        for i, number, text in ready:
            logger.info("SMS (console mode) to %s: %s", number, text)
            _log(kind=kind, to=number, text=text, status=SmsLog.Status.SENT, error="console mode: not actually sent")
            results[i] = True
        return results
    problem = _config_problem()
    if problem:
        for _, number, text in ready:
            _log(kind=kind, to=number, text=text, status=SmsLog.Status.FAILED, error=problem)
        return results
    for start in range(0, len(ready), CHUNK):
        chunk = ready[start:start + CHUNK]
        try:
            per = _call_onfon([(n, t) for _, n, t in chunk])
        except Exception as exc:  # noqa: BLE001 - network down, bad key, unexpected reply...
            logger.exception("SMS %r batch failed", kind)
            for _, number, text in chunk:
                _log(kind=kind, to=number, text=text, status=SmsLog.Status.FAILED, error=f"{type(exc).__name__}: {exc}")
            continue
        for i, number, text in chunk:
            ok, provider_id, error = per.get(number, (True, "", ""))
            results[i] = ok
            _log(kind=kind, to=number, text=text, status=SmsLog.Status.SENT if ok else SmsLog.Status.FAILED,
                 provider_id=provider_id, error=error)
    return results


def send_sms(*, kind: str, to, text: str) -> bool:
    """One message to one phone. Returns True only if the gateway accepted it."""
    return send_sms_many(kind=kind, items=[(to, text)])[0]
