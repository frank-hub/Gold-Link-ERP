import datetime
import secrets

from django.conf import settings
from django.core import signing
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.utils import timezone

from apps.accounts.models import User
from apps.crm.models import Lead
from apps.invoicing.models import Customer, Invoice
from apps.notifications.mailer import send_email
from apps.notifications.sms import normalize_phone, opt_out_text, send_sms, send_sms_many

from .models import Campaign, OptOut, Recipient, SmsOptOut

CONVERSION_WINDOW_DAYS = 14
STALE_CLAIM_MINUTES = 10
SALT = "marketing-unsubscribe"
SMS_MAX_CHARS = 400  # the message itself; the opt-out line and names are added on top


# ----------------------------------------------------------------- permissions
def can_manage_marketing(user) -> bool:
    return user.is_authenticated and user.role in (User.Role.SUPER_ADMIN, User.Role.MARKETING)


def can_view_marketing(user) -> bool:
    return can_manage_marketing(user) or (user.is_authenticated and user.role == User.Role.MANAGEMENT)


def _require_manage(user):
    if not can_manage_marketing(user):
        raise PermissionDenied("Only Marketing and Admin staff can run campaigns.")


# -------------------------------------------------------------------- opt-outs
def opted_out_emails() -> set:
    return set(OptOut.objects.values_list("email", flat=True))


def opted_out_phones() -> set:
    return set(SmsOptOut.objects.values_list("phone", flat=True))


def set_sms_opt_out(*, by_user, phone: str, opted_out: bool) -> str:
    """Staff mark that this number asked to stop campaign texts (or allow them again). Returns the clean number."""
    if not (can_manage_marketing(by_user) or by_user.is_authenticated and by_user.role == User.Role.SALES):
        raise PermissionDenied("You cannot change SMS opt-outs.")
    number = normalize_phone(phone)
    if not number:
        raise ValidationError("This customer has no valid Kenyan mobile number.")
    if opted_out:
        SmsOptOut.objects.get_or_create(phone=number)
    else:
        SmsOptOut.objects.filter(phone=number).delete()
    return number


def unsubscribe_token(email: str) -> str:
    return signing.dumps(email.strip().lower(), salt=SALT)


def email_from_token(token: str) -> str | None:
    try:
        return signing.loads(token, salt=SALT)
    except signing.BadSignature:
        return None


def unsubscribe(email: str) -> None:
    OptOut.objects.get_or_create(email=email.strip().lower())


def unsubscribe_url(email: str) -> str:
    base = getattr(settings, "BACKEND_URL", "http://127.0.0.1:8000").rstrip("/")
    return f"{base}/api/v1/marketing/unsubscribe/?t={unsubscribe_token(email)}"


# -------------------------------------------------------------------- audience
def audience(segment: str, channel: str = Campaign.Channel.EMAIL) -> list[dict]:
    """
    Everyone a campaign to this segment would reach on this channel: has an address (email, or a Kenyan mobile for SMS),
    is active, has not opted out, no duplicates.
    """
    sms = channel == Campaign.Channel.SMS
    blocked = opted_out_phones() if sms else opted_out_emails()
    rows, seen = [], set()

    def add(raw_email, raw_phone, name, **link):
        key = normalize_phone(raw_phone) if sms else (raw_email or "").strip().lower()
        if key and key not in blocked and key not in seen:
            seen.add(key)
            rows.append({"phone": key, "email": ""} if sms else {"email": key, "phone": ""})
            rows[-1].update(name=name, **link)

    if segment == Campaign.Segment.LEADS:
        open_stages = [Lead.Stage.NEW, Lead.Stage.QUALIFIED, Lead.Stage.PROPOSAL]
        for lead in Lead.objects.filter(stage__in=open_stages).order_by("id"):
            add(lead.contact_email, lead.contact_phone, lead.prospect_name, lead=lead)
        return rows
    customers = Customer.objects.filter(is_active=True, is_walk_in=False).order_by("id")
    if segment == Campaign.Segment.BUSINESS:
        customers = customers.filter(customer_type=Customer.Type.BUSINESS)
    elif segment == Campaign.Segment.INDIVIDUAL:
        customers = customers.filter(customer_type=Customer.Type.INDIVIDUAL)
    elif segment != Campaign.Segment.ALL:
        raise ValidationError({"segment": "Unknown segment."})
    for c in customers:
        add(c.email, c.phone, c.contact_person or c.name, customer=c)
    return rows


def segment_counts() -> dict:
    """{channel: {segment: people reached}} for the channels that can be sent today."""
    return {ch: {s.value: len(audience(s.value, ch)) for s in Campaign.Segment}
            for ch in (Campaign.Channel.EMAIL, Campaign.Channel.SMS)}


# ------------------------------------------------------------------- campaigns
@transaction.atomic
def launch_campaign(*, by_user, name, channel, segment, subject, message) -> Campaign:
    _require_manage(by_user)
    name, subject, message = (name or "").strip(), (subject or "").strip(), (message or "").strip()
    if channel not in (Campaign.Channel.EMAIL, Campaign.Channel.SMS):
        raise ValidationError({"channel": f"{channel} is coming soon. Email and SMS campaigns can be sent right now."})
    sms = channel == Campaign.Channel.SMS
    required = (("name", name), ("message", message)) if sms else (("name", name), ("subject", subject), ("message", message))
    for key, value in required:
        if not value:
            raise ValidationError({key: "This field is required."})
    if sms:
        subject = ""
        if len(message) > SMS_MAX_CHARS:
            raise ValidationError({"message": f"Keep the text under {SMS_MAX_CHARS} characters ({len(message)} now)."})
    people = audience(segment, channel)
    if not people:
        raise ValidationError({"segment": "No one in this segment has a " + ("mobile number" if sms else "email address") + " to send to."})
    campaign = Campaign.objects.create(name=name, channel=channel, segment=segment, subject=subject, message=message,
                                       created_by=by_user)
    Recipient.objects.bulk_create([Recipient(campaign=campaign, email=p["email"], phone=p["phone"], name=p["name"][:160],
                                             customer=p.get("customer"), lead=p.get("lead")) for p in people])
    return campaign


def _render(campaign: Campaign, name: str, email: str) -> dict:
    return {"body": campaign.message.replace("{name}", name or "there"), "unsubscribe_url": unsubscribe_url(email)}


def _deliver(campaign: Campaign, recipient: Recipient) -> bool:
    url = unsubscribe_url(recipient.email)
    return send_email(kind="campaign", to=[recipient.email], subject=campaign.subject, template="campaign",
                      context=_render(campaign, recipient.name, recipient.email),
                      headers={"List-Unsubscribe": f"<{url}>", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click"})


def _sms_text(campaign: Campaign, name: str) -> str:
    return f"{campaign.message.replace('{name}', name or 'there')}\n{opt_out_text()}"


def send_batch(campaign: Campaign | None = None, *, limit: int = 25) -> dict:
    """
    Sends the next `limit` pending messages (of one campaign, or of all active ones). Safe to run from the button and
    the scheduler at once: each run first claims its rows, so nobody gets the same message twice.
    """
    now = timezone.now()
    Recipient.objects.filter(status=Recipient.Status.SENDING,
                             claimed_at__lt=now - datetime.timedelta(minutes=STALE_CLAIM_MINUTES)).update(
        status=Recipient.Status.PENDING, claim="")  # a run that crashed mid-batch: put them back in the queue
    pending = Recipient.objects.filter(status=Recipient.Status.PENDING, campaign__status=Campaign.Status.ACTIVE)
    if campaign is not None:
        pending = pending.filter(campaign=campaign)
    ids = list(pending.order_by("campaign_id", "id").values_list("id", flat=True)[:limit])
    token = secrets.token_hex(8)
    Recipient.objects.filter(id__in=ids, status=Recipient.Status.PENDING).update(
        status=Recipient.Status.SENDING, claim=token, claimed_at=now)
    result = {"sent": 0, "failed": 0, "skipped": 0}
    blocked_emails, blocked_phones = opted_out_emails(), opted_out_phones()
    touched, texts = set(), []
    for r in Recipient.objects.filter(claim=token, status=Recipient.Status.SENDING).select_related("campaign"):
        touched.add(r.campaign_id)
        sms = r.campaign.channel == Campaign.Channel.SMS
        if (r.phone in blocked_phones) if sms else (r.email in blocked_emails):
            r.status, r.error = Recipient.Status.SKIPPED, "Opted out since the campaign was launched."
            result["skipped"] += 1
            r.save(update_fields=["status", "error"])
        elif sms:
            texts.append(r)  # sent together below, one request for the whole batch
        elif _deliver(r.campaign, r):
            r.status, r.sent_at, r.error = Recipient.Status.SENT, timezone.now(), ""
            result["sent"] += 1
            r.save(update_fields=["status", "sent_at", "error"])
        else:
            r.status, r.error = Recipient.Status.FAILED, "The mail server did not accept this message (see Email logs)."
            result["failed"] += 1
            r.save(update_fields=["status", "error"])
    if texts:
        outcomes = send_sms_many(kind="campaign", items=[(r.phone, _sms_text(r.campaign, r.name)) for r in texts])
        for r, ok in zip(texts, outcomes):
            if ok:
                r.status, r.sent_at, r.error = Recipient.Status.SENT, timezone.now(), ""
                result["sent"] += 1
            else:
                r.status, r.error = Recipient.Status.FAILED, "The SMS gateway did not accept this message (see Sms logs)."
                result["failed"] += 1
            r.save(update_fields=["status", "sent_at", "error"])
    for cid in touched:
        _complete_if_done(Campaign.objects.get(pk=cid))
    return result


def _complete_if_done(campaign: Campaign):
    open_rows = campaign.recipients.filter(status__in=[Recipient.Status.PENDING, Recipient.Status.SENDING]).exists()
    if not open_rows and campaign.status == Campaign.Status.ACTIVE:
        campaign.status, campaign.completed_at = Campaign.Status.COMPLETED, timezone.now()
        campaign.save(update_fields=["status", "completed_at"])


def cancel_campaign(*, by_user, campaign: Campaign) -> Campaign:
    _require_manage(by_user)
    if campaign.status != Campaign.Status.ACTIVE:
        raise ValidationError("Only an active campaign can be cancelled.")
    campaign.recipients.filter(status=Recipient.Status.PENDING).update(status=Recipient.Status.SKIPPED,
                                                                        error="Campaign cancelled.")
    campaign.status, campaign.completed_at = Campaign.Status.CANCELLED, timezone.now()
    campaign.save(update_fields=["status", "completed_at"])
    return campaign


def send_test(*, by_user, subject, message) -> bool:
    """One copy to the person clicking the button, so they can see it before anyone else does."""
    _require_manage(by_user)
    subject, message = (subject or "").strip(), (message or "").strip()
    if not subject or not message:
        raise ValidationError("Write a subject and a message first.")
    fake = Campaign(subject=f"[Test] {subject}", message=message)
    name = by_user.first_name or "there"
    return send_email(kind="campaign_test", to=[by_user.email], subject=fake.subject, template="campaign",
                      context=_render(fake, name, by_user.email))


def send_test_sms(*, by_user, phone, message) -> str:
    """One text to a number the sender types, so they can read it on a phone before anyone else does. Returns the number."""
    _require_manage(by_user)
    number = normalize_phone(phone)
    message = (message or "").strip()
    if not number:
        raise ValidationError({"phone": "Enter a Kenyan mobile number such as 0712345678."})
    if not message:
        raise ValidationError("Write a message first.")
    fake = Campaign(message=message)
    if not send_sms(kind="campaign_test", to=number, text="[Test] " + _sms_text(fake, by_user.first_name or "there")):
        raise ValidationError("The SMS gateway did not accept the test message. See Django admin > Sms logs for the reason.")
    return number


def conversions(campaign: Campaign) -> int:
    """Recipients who were invoiced (or bought at the till) within 14 days after their email was sent."""
    sent = list(campaign.recipients.filter(status=Recipient.Status.SENT, customer__isnull=False)
                .values_list("customer_id", "sent_at"))
    if not sent:
        return 0
    first_sent = {}
    for cid, at in sent:
        first_sent[cid] = at.date()
    bought = set()
    for cid, day in Invoice.objects.filter(status=Invoice.Status.SENT, customer_id__in=first_sent).values_list(
            "customer_id", "issue_date"):
        start = first_sent[cid]
        if start <= day <= start + datetime.timedelta(days=CONVERSION_WINDOW_DAYS):
            bought.add(cid)
    return len(bought)
