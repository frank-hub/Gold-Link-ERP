from django.core.management.base import BaseCommand

from apps.notifications.sms import normalize_phone, send_sms


class Command(BaseCommand):
    help = "Send one real test SMS to check the Onfon settings: python manage.py send_test_sms 0712345678"

    def add_arguments(self, parser):
        parser.add_argument("to")

    def handle(self, *args, to, **opts):
        if not normalize_phone(to):
            self.stdout.write(self.style.ERROR("That is not a Kenyan mobile number (try 0712345678 or 254712345678)."))
            return
        ok = send_sms(kind="test", to=to, text="Gold Link ERP test message. SMS is working.")
        self.stdout.write(self.style.SUCCESS("Accepted by the gateway. Check the phone.") if ok else
                          self.style.ERROR("Failed. See Django admin > Sms logs for the reason."))
