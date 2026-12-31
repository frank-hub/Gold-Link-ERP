"""CRM rules. Views only call these; they raise Django ValidationError / PermissionDenied."""
from decimal import Decimal

from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.db.models import Count, Max, Q, Sum
from django.db.models.functions import Coalesce

from apps.accounts.models import User
from apps.invoicing.models import Customer, Invoice

from .models import Lead

CUSTOMER_TYPES = {c[0] for c in Customer.Type.choices}


# ----------------------------------------------------------------- permissions
def _role(user, *roles) -> bool:
    return user.is_authenticated and user.role in roles


def can_manage_crm(user) -> bool:
    return _role(user, User.Role.SUPER_ADMIN, User.Role.SALES)


def can_view_customers(user) -> bool:
    return _role(user, User.Role.SUPER_ADMIN, User.Role.SALES, User.Role.MANAGEMENT, User.Role.FINANCE, User.Role.MARKETING)


def can_view_leads(user) -> bool:
    return _role(user, User.Role.SUPER_ADMIN, User.Role.SALES, User.Role.MANAGEMENT)


def _require_manage(user):
    if not can_manage_crm(user):
        raise PermissionDenied("Only Sales and Admin staff can change CRM records.")


# ------------------------------------------------------------------- customers
def customers_with_stats(user):
    """Customers with spend, orders and last interaction worked out from real invoices (till sales included)."""
    if not can_view_customers(user):
        return Customer.objects.none()
    issued = Q(invoices__status=Invoice.Status.SENT)
    return (Customer.objects.filter(is_walk_in=False)
            .annotate(orders_count=Count("invoices", filter=issued, distinct=True),
                      total_spent=Coalesce(Sum("invoices__total", filter=issued), Decimal("0")),
                      last_invoice_date=Max("invoices__issue_date", filter=issued))
            .order_by("name"))


def _clean_customer(data: dict, instance: Customer | None = None) -> dict:
    out = {}
    if "name" in data:
        name = (data["name"] or "").strip()
        if not name:
            raise ValidationError({"name": "Enter the account name."})
        clash = Customer.objects.filter(name__iexact=name, is_walk_in=False)
        if instance:
            clash = clash.exclude(pk=instance.pk)
        if clash.exists():
            raise ValidationError({"name": f"A customer called {name} already exists."})
        out["name"] = name
    if "customer_type" in data:
        if data["customer_type"] not in CUSTOMER_TYPES:
            raise ValidationError({"customer_type": "Choose Business or Individual."})
        out["customer_type"] = data["customer_type"]
    for key in ("contact_person", "email", "phone", "address", "notes"):
        if key in data:
            out[key] = (data[key] or "").strip()
    if instance is None and not out.get("phone"):
        raise ValidationError({"phone": "Enter a phone number."})
    if "phone" in out and not out["phone"]:
        raise ValidationError({"phone": "Enter a phone number."})
    return out


def create_customer(*, by_user, **data) -> Customer:
    _require_manage(by_user)
    clean = _clean_customer(data)
    clean.setdefault("contact_person", clean["name"])
    return Customer.objects.create(**clean)


def update_customer(*, by_user, customer: Customer, **data) -> Customer:
    _require_manage(by_user)
    if customer.is_walk_in:
        raise ValidationError("The walk-in record cannot be edited.")
    for key, value in _clean_customer(data, customer).items():
        setattr(customer, key, value)
    customer.save()
    return customer


def set_customer_active(*, by_user, customer: Customer, active: bool) -> Customer:
    _require_manage(by_user)
    customer.is_active = active
    customer.save(update_fields=["is_active"])
    return customer


# ----------------------------------------------------------------------- leads
def visible_leads(user):
    qs = Lead.objects.select_related("owner", "customer")
    if not can_view_leads(user):
        return qs.none()
    return qs.filter(owner=user) if user.role == User.Role.SALES else qs


def _clean_lead(data: dict) -> dict:
    out = {}
    for key in ("title", "prospect_name"):
        if key in data:
            value = (data[key] or "").strip()
            if not value:
                raise ValidationError({key: "This field is required."})
            out[key] = value
    for key in ("contact_phone", "contact_email"):
        if key in data:
            out[key] = (data[key] or "").strip()
    if "estimated_value" in data:
        if Decimal(data["estimated_value"]) < 0:
            raise ValidationError({"estimated_value": "The value cannot be negative."})
        out["estimated_value"] = data["estimated_value"]
    if "stage" in data:
        if data["stage"] not in Lead.Stage.values:
            raise ValidationError({"stage": "Unknown stage."})
        out["stage"] = data["stage"]
    return out


def create_lead(*, by_user, **data) -> Lead:
    _require_manage(by_user)
    clean = _clean_lead(data)
    return Lead.objects.create(owner=by_user, **clean)


def _own_lead(user, lead: Lead):
    _require_manage(user)
    if user.role == User.Role.SALES and lead.owner_id != user.id:
        raise PermissionDenied("You can only change your own leads.")


def update_lead(*, by_user, lead: Lead, customer=..., **data) -> Lead:
    """customer=None unlinks, a Customer links; leaving it out changes nothing."""
    _own_lead(by_user, lead)
    for key, value in _clean_lead(data).items():
        setattr(lead, key, value)
    if customer is not ...:
        if customer is not None and (not customer.is_active or customer.is_walk_in):
            raise ValidationError({"customer": "Choose an active customer."})
        lead.customer = customer
    lead.save()
    return lead


@transaction.atomic
def convert_lead(*, by_user, lead: Lead, customer_type: str = Customer.Type.BUSINESS) -> Customer:
    """Won lead -> new customer, and the lead points at it."""
    _own_lead(by_user, lead)
    if lead.stage != Lead.Stage.WON:
        raise ValidationError("Only a Won lead can be converted to a customer.")
    if lead.customer_id:
        raise ValidationError("This lead is already linked to a customer.")
    if not lead.contact_phone:
        raise ValidationError("Add a phone number to the lead before converting it.")
    customer = create_customer(by_user=by_user, name=lead.prospect_name, customer_type=customer_type,
                               contact_person=lead.prospect_name, email=lead.contact_email,
                               phone=lead.contact_phone, address="", notes=f"Converted from lead: {lead.title}")
    lead.customer = customer
    lead.save()
    return customer
