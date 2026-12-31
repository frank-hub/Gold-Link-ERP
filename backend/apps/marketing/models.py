from django.conf import settings
from django.db import models


class Campaign(models.Model):
    class Channel(models.TextChoices):
        EMAIL = "Email Service", "Email Service"
        SMS = "SMS Gateway", "SMS Gateway"
        MPESA = "M-Pesa Promo", "M-Pesa Promo"

    class Segment(models.TextChoices):
        ALL = "All Customers", "All Customers"
        BUSINESS = "Business Accounts", "Business Accounts"
        INDIVIDUAL = "Individual Buyers", "Individual Buyers"
        LEADS = "Open Leads", "Open Leads"

    class Status(models.TextChoices):
        ACTIVE = "Active", "Active"
        COMPLETED = "Completed", "Completed"
        CANCELLED = "Cancelled", "Cancelled"

    name = models.CharField(max_length=160)
    channel = models.CharField(max_length=20, choices=Channel.choices, default=Channel.EMAIL)
    segment = models.CharField(max_length=20, choices=Segment.choices)
    subject = models.CharField(max_length=200, blank=True)  # emails only
    message = models.TextField()
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self):
        return self.name


class Recipient(models.Model):
    """The audience is frozen when the campaign is launched, so progress and counts never shift underneath it."""

    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        SENDING = "SENDING", "Sending"
        SENT = "SENT", "Sent"
        FAILED = "FAILED", "Failed"
        SKIPPED = "SKIPPED", "Skipped"

    campaign = models.ForeignKey(Campaign, on_delete=models.CASCADE, related_name="recipients")
    email = models.EmailField(blank=True)  # email campaigns
    phone = models.CharField(max_length=15, blank=True)  # SMS campaigns, as 2547XXXXXXXX
    name = models.CharField(max_length=160, blank=True)
    customer = models.ForeignKey("invoicing.Customer", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    lead = models.ForeignKey("crm.Lead", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    status = models.CharField(max_length=8, choices=Status.choices, default=Status.PENDING, db_index=True)
    claim = models.CharField(max_length=32, blank=True)
    claimed_at = models.DateTimeField(null=True, blank=True)
    sent_at = models.DateTimeField(null=True, blank=True)
    error = models.CharField(max_length=300, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["campaign", "email", "phone"], name="one_row_per_address_per_campaign")]


class OptOut(models.Model):
    """Addresses that asked not to get campaign emails. Checked at launch and again just before each send."""

    email = models.EmailField(unique=True)
    created_at = models.DateTimeField(auto_now_add=True)


class SmsOptOut(models.Model):
    """Phone numbers (as 2547XXXXXXXX) that asked not to get campaign texts. Marked by staff on the customer record."""

    phone = models.CharField(max_length=15, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)
