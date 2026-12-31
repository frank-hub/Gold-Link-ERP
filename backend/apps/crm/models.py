from django.conf import settings
from django.db import models


class Lead(models.Model):
    """A sales opportunity. Customers themselves live in apps.invoicing.Customer so existing invoices keep working."""

    class Stage(models.TextChoices):
        NEW = "New", "New"
        QUALIFIED = "Qualified", "Qualified"
        PROPOSAL = "Proposal", "Proposal"
        WON = "Won", "Won"
        LOST = "Lost", "Lost"

    title = models.CharField(max_length=200)
    prospect_name = models.CharField(max_length=160)
    contact_phone = models.CharField(max_length=30, blank=True)
    contact_email = models.EmailField(blank=True)
    estimated_value = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    stage = models.CharField(max_length=10, choices=Stage.choices, default=Stage.NEW)
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="leads")
    customer = models.ForeignKey("invoicing.Customer", null=True, blank=True, on_delete=models.SET_NULL,
                                 related_name="leads", help_text="Set when the lead is converted or linked.")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at", "-id"]
        constraints = [models.CheckConstraint(condition=models.Q(estimated_value__gte=0), name="lead_value_not_negative")]

    def __str__(self):
        return self.title
