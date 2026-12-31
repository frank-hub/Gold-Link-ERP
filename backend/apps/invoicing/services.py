"""
Business rules for Invoicing.

Who can do what
- FINANCE, SALES and SUPER_ADMIN create, issue and take payment on invoices.
- A SALES rep only ever sees and works on invoices they created.
- MANAGEMENT can view everything, read-only.
- Only SUPER_ADMIN cancels an invoice (and only while nothing has been paid).
- A SALES rep must sign off every cash payment with their own staff number (GLN-###).

Lifecycle: DRAFT -> SENT (stock leaves here) -> paid down by payments -> (SENT shown as Unpaid /
Partially Paid / Paid / Overdue) or CANCELLED (stock comes back).
"""
import datetime
import logging
from decimal import ROUND_HALF_UP, Decimal

from django.contrib.auth import get_user_model
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.db.models import F, Q
from django.utils import timezone

from apps.inventory import services as inventory
from apps.inventory.models import Product, StockMovement

from .models import Customer, Invoice, InvoiceItem, InvoiceSequence, Payment

User = get_user_model()
log = logging.getLogger(__name__)

VAT_RATE = Decimal("0.16")
PAYMENT_METHODS = {Payment.Method.CASH}
CENTS = Decimal("0.01")


# ----------------------------------------------------------------- permissions
def can_view_invoices(user) -> bool:
    return user.is_authenticated and user.role in (
        User.Role.SUPER_ADMIN, User.Role.FINANCE, User.Role.SALES, User.Role.MANAGEMENT)


def can_work_invoices(user) -> bool:
    return user.is_authenticated and user.role in (User.Role.SUPER_ADMIN, User.Role.FINANCE, User.Role.SALES)


def is_admin(user) -> bool:
    return user.is_authenticated and user.role == User.Role.SUPER_ADMIN


def visible_invoices(user):
    qs = Invoice.objects.select_related("customer", "created_by").prefetch_related("items", "payments__received_by")
    if not can_view_invoices(user):
        return qs.none()
    if user.role == User.Role.SALES:
        return qs.filter(created_by=user)
    return qs


def require_work(user, invoice: Invoice | None = None):
    if not can_work_invoices(user):
        raise PermissionDenied("You do not have permission to change invoices.")
    if invoice is not None and user.role == User.Role.SALES and invoice.created_by_id != user.id:
        raise PermissionDenied("You can only work on invoices you created.")


# ---------------------------------------------------------------------- status
def display_status(inv: Invoice, today=None) -> str:
    today = today or timezone.localdate()
    if inv.status == Invoice.Status.DRAFT:
        return "Draft"
    if inv.status == Invoice.Status.CANCELLED:
        return "Cancelled"
    if inv.paid_amount >= inv.total:
        return "Paid"
    if inv.due_date < today:
        return "Overdue"
    return "Partially Paid" if inv.paid_amount > 0 else "Unpaid"


# ---------------------------------------------------------------------- totals
def money(value) -> Decimal:
    return Decimal(value).quantize(CENTS, rounding=ROUND_HALF_UP)


def compute_totals(lines, discount):
    """lines: iterable of (unit_price, quantity, vat_exempt). Discount is a flat KES amount, spread
    across the lines in proportion, so VAT is only charged on what is actually paid for taxable goods."""
    discount = money(discount or 0)
    subtotal = money(sum((Decimal(p) * q for p, q, _ in lines), Decimal("0")))
    if discount < 0:
        raise ValidationError({"discount": "Discount cannot be negative."})
    if discount > subtotal:
        raise ValidationError({"discount": "Discount cannot be more than the subtotal."})
    taxable = sum((Decimal(p) * q for p, q, exempt in lines if not exempt), Decimal("0"))
    taxable_after = taxable * (subtotal - discount) / subtotal if subtotal else Decimal("0")
    tax = money(taxable_after * VAT_RATE)
    return {"subtotal": subtotal, "discount": discount, "tax": tax, "total": subtotal - discount + tax}


def _apply_totals(invoice: Invoice, discount):
    items = list(InvoiceItem.objects.filter(invoice=invoice))
    totals = compute_totals([(i.unit_price, i.quantity, i.vat_exempt) for i in items], discount)
    for field, value in totals.items():
        setattr(invoice, field, value)


# ---------------------------------------------------------------- draft create
def _write_items(invoice: Invoice, raw_items):
    if not raw_items:
        raise ValidationError({"items": "Add at least one line item."})
    seen = {}
    for row in raw_items:  # merge repeated products into one line
        seen[row["product"].pk] = seen.get(row["product"].pk, 0) + int(row["quantity"])
    products = {p.pk: p for p in Product.objects.filter(pk__in=seen)}
    InvoiceItem.objects.filter(invoice=invoice).delete()
    for pk, qty in seen.items():
        product = products[pk]
        if not product.is_active:
            raise ValidationError({"items": f"{product.name} is no longer sold."})
        if qty <= 0:
            raise ValidationError({"items": "Quantity must be at least 1."})
        InvoiceItem.objects.create(invoice=invoice, product=product, sku=product.sku, name=product.name,
                                   quantity=qty, unit_price=product.unit_price, vat_exempt=product.vat_exempt)


@transaction.atomic
def save_draft(*, by_user, customer, items, due_date, discount=0, invoice: Invoice | None = None,
               source=Invoice.Source.INVOICE) -> Invoice:
    require_work(by_user, invoice)
    if invoice is not None and invoice.status != Invoice.Status.DRAFT:
        raise ValidationError("Only draft invoices can be edited. Issued invoices are final.")
    if not customer.is_active:
        raise ValidationError({"customer": "This customer is inactive."})
    if invoice is None:
        invoice = Invoice(created_by=by_user, due_date=due_date, customer=customer, source=source)
    invoice.customer, invoice.due_date = customer, due_date
    invoice.customer_name, invoice.customer_email = customer.name, customer.email
    invoice.save()
    _write_items(invoice, items)
    _apply_totals(invoice, discount)
    invoice.save()
    return invoice


@transaction.atomic
def delete_draft(*, by_user, invoice: Invoice):
    require_work(by_user, invoice)
    if invoice.status != Invoice.Status.DRAFT:
        raise ValidationError("Only drafts can be deleted. Ask an administrator to cancel an issued invoice.")
    invoice.delete()


# ----------------------------------------------------------------------- issue
def _next_number(year: int) -> str:
    seq, _ = InvoiceSequence.objects.select_for_update().get_or_create(year=year)
    seq.last_number += 1
    seq.save(update_fields=["last_number"])
    return f"INV-{year}-{seq.last_number:04d}"


@transaction.atomic
def _issue(*, by_user, invoice_id) -> Invoice:
    invoice = Invoice.objects.select_for_update().get(pk=invoice_id)
    require_work(by_user, invoice)
    if invoice.status != Invoice.Status.DRAFT:
        raise ValidationError("This invoice has already been issued.")
    today = timezone.localdate()
    if invoice.due_date < today:
        raise ValidationError({"due_date": "The due date cannot be in the past."})
    # lock products in a fixed order so two invoices issued at once cannot deadlock
    items = list(InvoiceItem.objects.filter(invoice=invoice).select_related("product").order_by("product_id"))
    for item in items:  # take current prices at the moment of issue
        item.unit_price, item.vat_exempt = item.product.unit_price, item.product.vat_exempt
        item.name, item.sku = item.product.name, item.product.sku
        item.save(update_fields=["unit_price", "vat_exempt", "name", "sku"])
    _apply_totals(invoice, invoice.discount)
    invoice.number = _next_number(today.year)
    for item in items:
        inventory.apply_movement(product_id=item.product_id, type=StockMovement.Type.SALE,
                                 quantity_change=-item.quantity, reference=invoice.number, user=by_user)
    invoice.status, invoice.issue_date = Invoice.Status.SENT, today
    invoice.save()
    return invoice


def issue_invoice(*, by_user, invoice: Invoice, send_email=False) -> Invoice:
    issued = _issue(by_user=by_user, invoice_id=invoice.pk)
    if send_email:
        send_invoice_email(issued)
        send_invoice_sms(issued)
    return issued


def create_invoice(*, by_user, customer, items, due_date, discount=0, issue=False, send_email=False) -> Invoice:
    draft = save_draft(by_user=by_user, customer=customer, items=items, due_date=due_date, discount=discount)
    return issue_invoice(by_user=by_user, invoice=draft, send_email=send_email) if issue else draft


def send_invoice_email(invoice: Invoice) -> bool:
    """Emails the invoice with a PDF attached. Returns False (never raises) so a mail problem cannot undo a sale."""
    from apps.notifications import notify

    if invoice.status != Invoice.Status.SENT or not invoice.customer_email:
        return False
    if not notify.invoice_email(invoice):
        return False
    now = timezone.now()
    Invoice.objects.filter(pk=invoice.pk).update(emailed_at=now)
    invoice.emailed_at = now
    return True


def send_invoice_sms(invoice: Invoice) -> bool:
    """Texts the customer that the invoice was issued. Best-effort like the email: never raises."""
    from apps.notifications import notify

    if invoice.status != Invoice.Status.SENT or invoice.source != Invoice.Source.INVOICE:
        return False
    return notify.invoice_sms(invoice)


# --------------------------------------------------------------------- payment
def _signoff_for(user, typed: str) -> str:
    typed = (typed or "").strip().upper()
    employee = getattr(user, "employee", None)
    own = employee.staff_id.upper() if employee and employee.staff_id else ""
    if user.role == User.Role.SALES:
        if not own:
            raise ValidationError({"signoff_staff_id": "Your account has no staff number yet, so you cannot sign off payments. Ask HR."})
        if not typed:
            raise ValidationError({"signoff_staff_id": "Enter your staff number to sign off this payment."})
    if typed and own and typed != own:
        raise ValidationError({"signoff_staff_id": "That staff number does not match your account."})
    if typed and not own:
        raise ValidationError({"signoff_staff_id": "Your account has no staff number to sign off with."})
    return own if typed else ""


@transaction.atomic
def record_payment(*, by_user, invoice_id, amount, signoff_staff_id="", method=Payment.Method.CASH, note="",
                   tendered=None, notify_customer=True) -> Payment:
    invoice = Invoice.objects.select_for_update().get(pk=invoice_id)
    require_work(by_user, invoice)
    if invoice.status != Invoice.Status.SENT:
        raise ValidationError("Payments can only be recorded on issued invoices.")
    if method not in PAYMENT_METHODS:
        raise ValidationError({"method": "This payment method is not available yet."})
    amount = money(amount)
    if amount <= 0:
        raise ValidationError({"amount": "Amount must be more than zero."})
    if amount > invoice.balance:
        raise ValidationError({"amount": f"That is more than the balance due (KES {invoice.balance:,.2f})."})
    signed = _signoff_for(by_user, signoff_staff_id)
    payment = Payment.objects.create(invoice=invoice, amount=amount, method=method, received_by=by_user,
                                     signed_off_by=signed, note=note.strip(), tendered=tendered)
    invoice.paid_amount += amount
    invoice.save(update_fields=["paid_amount"])
    if notify_customer:
        from apps.notifications import notify
        transaction.on_commit(lambda: notify.payment_receipt(payment.pk))
    return payment


# ------------------------------------------------------------------------- POS
def walk_in_customer() -> Customer:
    customer, _ = Customer.objects.get_or_create(is_walk_in=True, defaults={"name": "Walk-in Customer"})
    return customer


@transaction.atomic
def _pos_sale(*, by_user, customer, items, discount, tendered, signoff_staff_id) -> Invoice:
    """Draft -> issue (stock leaves) -> cash payment, all or nothing: any failure rolls the whole sale back."""
    require_work(by_user)
    _signoff_for(by_user, signoff_staff_id)  # fail early, before touching stock
    today = timezone.localdate()
    draft = save_draft(by_user=by_user, customer=customer, items=items, due_date=today, discount=discount,
                       source=Invoice.Source.POS)
    invoice = _issue(by_user=by_user, invoice_id=draft.pk)
    if invoice.total <= 0:
        raise ValidationError("A sale must have a total above zero.")
    tendered = invoice.total if tendered in (None, "") else money(tendered)
    if tendered < invoice.total:
        raise ValidationError({"amount_tendered": f"Cash received is less than the total (KES {invoice.total:,.2f})."})
    record_payment(by_user=by_user, invoice_id=invoice.pk, amount=invoice.total, signoff_staff_id=signoff_staff_id,
                   note="POS sale", tendered=tendered, notify_customer=False)
    return Invoice.objects.get(pk=invoice.pk)


def create_pos_sale(*, by_user, items, discount=0, customer=None, tendered=None, signoff_staff_id="",
                    send_email=True) -> Invoice:
    """A till sale: a normal invoice that is issued and paid in one step. Emailing the receipt is best-effort."""
    customer = customer or walk_in_customer()
    if not customer.is_active:
        raise ValidationError({"customer": "This customer is inactive."})
    invoice = _pos_sale(by_user=by_user, customer=customer, items=items, discount=discount, tendered=tendered,
                        signoff_staff_id=signoff_staff_id)
    if send_email and invoice.customer_email:
        send_invoice_email(invoice)
    return invoice


def pos_sales_for(user, *, day=None):
    """POS sales the user may see; a Sales rep sees only their own. day=None means all dates."""
    qs = visible_invoices(user).filter(source=Invoice.Source.POS, status__in=[Invoice.Status.SENT, Invoice.Status.CANCELLED])
    return qs.filter(issue_date=day) if day else qs


# ---------------------------------------------------------------------- cancel
@transaction.atomic
def cancel_invoice(*, by_user, invoice_id, reason) -> Invoice:
    if not is_admin(by_user):
        raise PermissionDenied("Only an administrator can cancel an issued invoice.")
    invoice = Invoice.objects.select_for_update().get(pk=invoice_id)
    if invoice.status != Invoice.Status.SENT:
        raise ValidationError("Only issued invoices can be cancelled.")
    if invoice.paid_amount > 0 and invoice.source != Invoice.Source.POS:
        raise ValidationError("This invoice has payments recorded, so it cannot be cancelled.")
    if not reason or not reason.strip():
        raise ValidationError({"reason": "Give a reason for cancelling."})
    for item in InvoiceItem.objects.filter(invoice=invoice).order_by("product_id"):
        inventory.apply_movement(product_id=item.product_id, type=StockMovement.Type.RETURN,
                                 quantity_change=item.quantity, reference=f"{invoice.number} cancelled", user=by_user)
    invoice.status, invoice.cancelled_reason = Invoice.Status.CANCELLED, reason.strip()
    invoice.cancelled_by, invoice.cancelled_at = by_user, timezone.now()
    invoice.save()
    return invoice


# ------------------------------------------------------------------- listings
def filter_by_status(qs, label: str, today=None):
    today = today or timezone.localdate()
    sent = qs.filter(status=Invoice.Status.SENT)
    open_ = sent.filter(paid_amount__lt=F("total"))
    return {
        "draft": qs.filter(status=Invoice.Status.DRAFT),
        "cancelled": qs.filter(status=Invoice.Status.CANCELLED),
        "paid": sent.filter(paid_amount__gte=F("total")),
        "overdue": open_.filter(due_date__lt=today),
        "unpaid": open_.filter(due_date__gte=today, paid_amount=0),
        "partial": open_.filter(due_date__gte=today, paid_amount__gt=0),
        "open": open_,
    }.get(label.lower(), qs)
