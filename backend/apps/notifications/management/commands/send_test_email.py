from django.core.management.base import BaseCommand

from apps.notifications.mailer import send_email


class Command(BaseCommand):
    help = "Send a test email to check the SMTP settings: python manage.py send_test_email you@example.com"

    def add_arguments(self, parser):
        parser.add_argument("to")

    def handle(self, *args, to, **opts):
        ok = send_email(kind="test", to=[to], subject="Gold Link ERP test email", template="test",
                        context={"to": to})
        self.stdout.write(self.style.SUCCESS("Sent. Check the inbox (and spam).") if ok else
                          self.style.ERROR("Failed. See Django admin > Email logs, or the error above, for the reason."))
