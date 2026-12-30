"""
What the ERP tells people, and when. Each function is called from the service that made the change,
AFTER the database transaction commits (transaction.on_commit), takes ids not objects, and never raises.
"""
import datetime
import logging

from django.contrib.auth import get_user_model
from django.db.models import F
from django.utils import timezone

from .mailer import branding, send_email
from .models import EmailLog

logger = logging.getLogger(__name__)
User = get_user_model()


def kes(value) -> str:
    return f"KES {value:,.2f}"


def _safe(fn):
    """Notifications are a courtesy: whatever goes wrong in here must not reach the caller."""
    def wrapper(*args, **kwargs):
        try:
            return fn(*args, **kwargs)
        except Exception:  # noqa: BLE001
            logger.exception("Notification %s failed", fn.__name__)
            return False
    wrapper.__name__ = fn.__name__
    return wrapper


def _emails_for(*roles) -> list[str]:
    return list(User.objects.filter(is_active=True, role__in=roles).exclude(email="").values_list("email", flat=True))


def _full_name(user) -> str:
    return (user.get_full_name() or user.email) if user else ""


# --------------------------------------------------------------------- invoice
@_safe
def invoice_email(invoice) -> bool:
    from apps.invoicing.models import InvoiceItem

    from .pdf import render_invoice_pdf

    attachments = []
    try:
        attachments.append((f"{invoice.number}.pdf", render_invoice_pdf(invoice), "application/pdf"))
    except Exception:  # noqa: BLE001 - still send the email, just without the PDF
        logger.exception("Could not build PDF for %s", invoice.number)
    items = [{"quantity": i.quantity, "name": i.name, "unit_price": kes(i.unit_price), "line_total": kes(i.line_total)}
             for i in InvoiceItem.objects.filter(invoice=invoice)]
    receipt = invoice.source == "POS"
    ctx = {"name": invoice.customer_name, "number": invoice.number, "items": items, "is_receipt": receipt, "subtotal": kes(invoice.subtotal),
           "discount": kes(invoice.discount), "tax": kes(invoice.tax), "total": kes(invoice.total),
           "balance": kes(invoice.balance), "due_date": f"{invoice.due_date:%d %b %Y}", "has_pdf": bool(attachments)}
    return send_email(kind="invoice", to=[invoice.customer_email], subject=f"{'Receipt' if receipt else 'Invoice'} {invoice.number} from {branding()['company_name']}",
                      template="invoice", context=ctx, attachments=attachments)


@_safe
def payment_receipt(payment_id) -> bool:
    from apps.invoicing.models import Payment

    p = Payment.objects.select_related("invoice").get(pk=payment_id)
    inv = p.invoice
    if not inv.customer_email:
        return False
    ctx = {"name": inv.customer_name, "number": inv.number, "amount": kes(p.amount), "method": p.get_method_display(),
           "paid_on": timezone.localtime(p.received_at).strftime("%d %b %Y, %H:%M"), "balance": kes(inv.balance),
           "settled": inv.balance <= 0}
    return send_email(kind="receipt", to=[inv.customer_email], subject=f"Payment received for invoice {inv.number}",
                      template="receipt", context=ctx)


# ----------------------------------------------------------------------- leave
@_safe
def leave_decision(leave_id) -> bool:
    from apps.hr.models import LeaveRequest

    leave = LeaveRequest.objects.select_related("employee__user", "leave_type", "reviewed_by").get(pk=leave_id)
    user = leave.employee.user
    reviewer = leave.reviewed_by
    approved = leave.status == LeaveRequest.Status.APPROVED
    ctx = {"name": user.first_name or "there", "approved": approved, "leave_type": leave.leave_type.name,
           "start": f"{leave.start_date:%a %d %b %Y}", "end": f"{leave.end_date:%a %d %b %Y}", "days": f"{leave.days:g}",
           "reviewer": _full_name(getattr(reviewer, "user", reviewer)), "note": leave.review_note}
    word = "approved" if approved else "declined"
    return send_email(kind="leave_decision", to=[user.email], subject=f"Your {leave.leave_type.name} leave request was {word}",
                      template="leave_decision", context=ctx)


# ----------------------------------------------------------------------- stock
@_safe
def stock_alert(product_id, previous: int, current: int) -> bool:
    from apps.inventory.models import Product

    product = Product.objects.select_related("category").get(pk=product_id)
    to = _emails_for(User.Role.INVENTORY) or _emails_for(User.Role.SUPER_ADMIN)
    out = current <= 0
    ctx = {"product": product.name, "sku": product.sku, "category": product.category.name, "stock": current,
           "unit": product.unit, "min_stock": product.min_stock, "out": out, "previous": previous}
    subject = f"{'Out of stock' if out else 'Low stock'}: {product.name} ({current} {product.unit} left)"
    return send_email(kind="low_stock", to=to, subject=subject, template="low_stock", context=ctx)


# --------------------------------------------------------------------- overdue
def overdue_reminders(*, today=None, every_days=7, dry_run=False) -> dict:
    """
    Reminds customers about overdue invoices (at most once every `every_days` per invoice) and sends
    Finance one summary of everything overdue. Safe to run daily: the cooldown stops repeat emails.
    """
    from apps.invoicing.models import Invoice

    today = today or timezone.localdate()
    cutoff = timezone.now() - datetime.timedelta(days=every_days)
    overdue = (Invoice.objects.filter(status=Invoice.Status.SENT, paid_amount__lt=F("total"), due_date__lt=today)
               .order_by("due_date"))
    result = {"overdue": overdue.count(), "reminded": 0, "failed": 0, "skipped_recent": 0, "no_email": 0, "summary_sent": False}
    rows = []
    for inv in overdue:
        days_late = (today - inv.due_date).days
        rows.append({"number": inv.number, "customer": inv.customer_name, "due": f"{inv.due_date:%d %b %Y}",
                     "days": days_late, "balance": kes(inv.balance)})
        if not inv.customer_email:
            result["no_email"] += 1
            continue
        if inv.last_reminder_at and inv.last_reminder_at > cutoff:
            result["skipped_recent"] += 1
            continue
        if dry_run:
            result["reminded"] += 1
            continue
        ctx = {"name": inv.customer_name, "number": inv.number, "due_date": f"{inv.due_date:%d %b %Y}", "days": days_late,
               "balance": kes(inv.balance), "total": kes(inv.total)}
        if send_email(kind="overdue_customer", to=[inv.customer_email], subject=f"Reminder: invoice {inv.number} is overdue",
                      template="overdue_customer", context=ctx):
            Invoice.objects.filter(pk=inv.pk).update(last_reminder_at=timezone.now(), reminder_count=F("reminder_count") + 1)
            result["reminded"] += 1
        else:
            result["failed"] += 1
    if rows and not dry_run:
        to = _emails_for(User.Role.FINANCE) or _emails_for(User.Role.SUPER_ADMIN)
        result["summary_sent"] = send_email(kind="overdue_summary", to=to, subject=f"{len(rows)} overdue invoice(s) need follow-up",
                                            template="overdue_summary", context={"rows": rows, "count": len(rows)})
    return result
