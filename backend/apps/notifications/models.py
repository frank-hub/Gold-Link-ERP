from django.db import models


class EmailLog(models.Model):
    """One row per email the system tried to send, so 'did it go out?' always has an answer."""

    class Status(models.TextChoices):
        SENT = "SENT", "Sent"
        FAILED = "FAILED", "Failed"
        SKIPPED = "SKIPPED", "Skipped"

    kind = models.CharField(max_length=40)  # invoice, receipt, leave_decision, low_stock, overdue_customer, ...
    to = models.CharField(max_length=500)
    subject = models.CharField(max_length=255)
    status = models.CharField(max_length=10, choices=Status.choices)
    error = models.CharField(max_length=500, blank=True)
    attachments = models.CharField(max_length=255, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self):
        return f"{self.kind} to {self.to} [{self.status}]"
