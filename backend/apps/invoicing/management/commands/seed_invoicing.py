from django.core.management.base import BaseCommand

from apps.invoicing.models import Customer

SAMPLE = [
    ("Nairobi Fiber Hub Ltd", "accounts@nairobifiberhub.example", "0700 100 200", "Westlands, Nairobi"),
    ("Murang'a Tech Centre", "info@murangatech.example", "0711 200 300", "Murang'a Town"),
    ("Kilimani Apartments Mgmt", "manager@kilimaniapts.example", "0722 300 400", "Kilimani, Nairobi"),
    ("Thika Road Cyber", "hello@thikacyber.example", "0733 400 500", "Thika Road, Nairobi"),
    ("Savanna Schools", "bursar@savannaschools.example", "0744 500 600", "Ruiru"),
]


class Command(BaseCommand):
    help = "Creates sample customers until the CRM module exists. Safe to run more than once."

    def handle(self, *args, **options):
        made = sum(Customer.objects.get_or_create(name=n, defaults=dict(email=e, phone=p, address=a))[1]
                   for n, e, p, a in SAMPLE)
        self.stdout.write(self.style.SUCCESS(f"{made} sample customers created."))
