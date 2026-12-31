"""
The single place the ERP sends email from.

send_email() NEVER raises: a mail server that is down, slow or misconfigured must not undo a sale,
a leave decision or a password reset request. Every attempt is written to EmailLog, so a failure is
visible (Django admin -> Email logs) instead of silent.
"""
import logging
import re

from django.conf import settings
from django.core.mail import EmailMultiAlternatives
from django.template import Context
from django.template.loader import get_template, render_to_string

from .models import EmailLog

logger = logging.getLogger(__name__)
_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def branding() -> dict:
    """Company details shown in every email and on the invoice PDF. All optional, set in settings/.env."""
    g = lambda name, default="": getattr(settings, name, default)  # noqa: E731
    return {
        "company_name": g("COMPANY_NAME", "Gold Link Networks"),
        "company_address": g("COMPANY_ADDRESS"),
        "company_phone": g("COMPANY_PHONE"),
        "company_email": g("COMPANY_EMAIL"),
        "payment_instructions": g("PAYMENT_INSTRUCTIONS"),
        "frontend_url": g("FRONTEND_URL", "").rstrip("/"),
    }


def _clean(addresses) -> list[str]:
    seen, out = set(), []
    for a in addresses or []:
        a = (a or "").strip()
        if a and _EMAIL.match(a) and a.lower() not in seen:
            seen.add(a.lower())
            out.append(a)
    return out


def _log(**fields):
    try:
        EmailLog.objects.create(**{k: (v[:500] if isinstance(v, str) else v) for k, v in fields.items()})
    except Exception:  # noqa: BLE001 - logging must never be the thing that breaks a request
        logger.exception("Could not write EmailLog")


def send_email(*, kind, to, subject, template, context=None, attachments=None, headers=None) -> bool:
    """
    template: name under templates/emails/ (needs <name>.txt and <name>.html).
    attachments: list of (filename, bytes, mimetype).
    Returns True only if the mail server accepted the message.
    """
    recipients = _clean(to if isinstance(to, (list, tuple, set)) else [to])
    if not recipients:
        _log(kind=kind, to=str(to or "")[:500], subject=subject, status=EmailLog.Status.SKIPPED,
             error="No valid recipient address.")
        return False
    names = ", ".join(a[0] for a in attachments or [])
    try:
        ctx = {**branding(), **(context or {}), "subject": subject}
        # plain text must not be HTML-escaped (links contain "&"), the html part must be
        text = get_template(f"emails/{template}.txt").template.render(Context(ctx, autoescape=False))
        html = render_to_string(f"emails/{template}.html", ctx)
        message = EmailMultiAlternatives(subject, text, getattr(settings, "DEFAULT_FROM_EMAIL", None), recipients,
                                         headers=headers or None)
        reply_to = getattr(settings, "EMAIL_REPLY_TO", "")
        if reply_to:
            message.reply_to = [reply_to]
        message.attach_alternative(html, "text/html")
        for filename, content, mimetype in attachments or []:
            message.attach(filename, content, mimetype)
        message.send(fail_silently=False)
    except Exception as exc:  # noqa: BLE001 - SMTP down, bad password, template bug...
        logger.exception("Email %r to %s failed", kind, recipients)
        _log(kind=kind, to=", ".join(recipients), subject=subject, status=EmailLog.Status.FAILED,
             error=f"{type(exc).__name__}: {exc}", attachments=names)
        return False
    _log(kind=kind, to=", ".join(recipients), subject=subject, status=EmailLog.Status.SENT, attachments=names)
    return True
