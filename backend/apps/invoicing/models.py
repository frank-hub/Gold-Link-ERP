from decimal import Decimal

from django.conf import settings
from django.db import models
from django.utils import timezone


class Customer(models.Model):
    """The one customer list for CRM, invoicing and POS. The CRM module (apps.crm) manages it."""

    class Type(models.TextChoices):
        BUSINESS = "Business", "Business"
        INDIVIDUAL = "Individual", "Individual"

    name = models.CharField(max_length=160)
    customer_type = models.CharField(max_length=12, choices=Type.choices, default=Type.BUSINESS)
    contact_person = models.CharField(max_length=160, blank=True)
    notes = models.CharField(max_length=500, blank=True)
    created_at = models.DateTimeField(default=timezone.now)
    email = models.EmailField(blank=True)
    phone = models.CharField(max_length=30, blank=True)
    address = models.CharField(max_length=255, blank=True)
    is_active = models.BooleanField(default=True)
    is_walk_in = models.BooleanField(default=False, help_text="The shared record used for POS sales to anyone.")

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class InvoiceSequence(models.Model):
    """One row per year; locked while an invoice number is issued so numbers never repeat or skip."""

    year = models.PositiveIntegerField(unique=True)
    last_number = models.PositiveIntegerField(default=0)


class Invoice(models.Model):
    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Draft"
        SENT = "SENT", "Issued"
        CANCELLED = "CANCELLED", "Cancelled"

    class Source(models.TextChoices):
        INVOICE = "INVOICE", "Invoice"
        POS = "POS", "POS sale"

    source = models.CharField(max_length=10, choices=Source.choices, default=Source.INVOICE, db_index=True)
    number = models.CharField(max_length=20, blank=True, db_index=True)  # assigned on issue: INV-2026-0001
    customer = models.ForeignKey(Customer, on_delete=models.PROTECT, related_name="invoices")
    customer_name = models.CharField(max_length=160)    # snapshot: the invoice never changes if the customer does
    customer_email = models.EmailField(blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL,
                                   related_name="invoices_created")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.DRAFT)
    issue_date = models.DateField(null=True, blank=True)
    due_date = models.DateField()
    subtotal = models.DecimalField(max_digits=14, decimal_places=2, default=Decimal("0"))
    discount = models.DecimalField(max_digits=14, decimal_places=2, default=Decimal("0"))
    tax = models.DecimalField(max_digits=14, decimal_places=2, default=Decimal("0"))
    total = models.DecimalField(max_digits=14, decimal_places=2, default=Decimal("0"))
    paid_amount = models.DecimalField(max_digits=14, decimal_places=2, default=Decimal("0"))
    emailed_at = models.DateTimeField(null=True, blank=True)
    last_reminder_at = models.DateTimeField(null=True, blank=True)
    reminder_count = models.PositiveSmallIntegerField(default=0)
    cancelled_reason = models.CharField(max_length=255, blank=True)
    cancelled_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
                                     related_name="invoices_cancelled")
    cancelled_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [
            models.CheckConstraint(condition=models.Q(paid_amount__lte=models.F("total")), name="invoice_not_overpaid"),
        ]

    @property
    def balance(self) -> Decimal:
        return self.total - self.paid_amount

    @property
    def display_number(self) -> str:
        return self.number or f"DRAFT-{self.pk}"

    def __str__(self):
        return self.display_number


class InvoiceItem(models.Model):
    invoice = models.ForeignKey(Invoice, on_delete=models.CASCADE, related_name="items")
    product = models.ForeignKey("inventory.Product", on_delete=models.PROTECT, related_name="+")
    sku = models.CharField(max_length=40)
    name = models.CharField(max_length=160)
    quantity = models.PositiveIntegerField()
    unit_price = models.DecimalField(max_digits=12, decimal_places=2)
    vat_exempt = models.BooleanField(default=False)

    class Meta:
        ordering = ["id"]
        constraints = [
            models.UniqueConstraint(fields=["invoice", "product"], name="one_line_per_product"),
            models.CheckConstraint(condition=models.Q(quantity__gt=0), name="item_quantity_positive"),
        ]

    @property
    def line_total(self) -> Decimal:
        return self.unit_price * self.quantity


class Payment(models.Model):
    class Method(models.TextChoices):
        CASH = "CASH", "Cash"
        # MPESA = "MPESA", "M-Pesa"   <- planned; add here and in services.PAYMENT_METHODS

    invoice = models.ForeignKey(Invoice, on_delete=models.PROTECT, related_name="payments")
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    method = models.CharField(max_length=10, choices=Method.choices, default=Method.CASH)
    received_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL,
                                    related_name="payments_received")
    signed_off_by = models.CharField(max_length=20, blank=True, help_text="Staff number of the person who signed off the cash.")
    tendered = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True,
                                   help_text="Cash handed over at the till; change = tendered - amount.")
    note = models.CharField(max_length=255, blank=True)
    received_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["received_at", "id"]
        constraints = [models.CheckConstraint(condition=models.Q(amount__gt=0), name="payment_positive")]
