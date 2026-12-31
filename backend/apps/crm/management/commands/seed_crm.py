from django.core.management.base import BaseCommand

from apps.accounts.models import User
from apps.crm.models import Lead

SAMPLE = [
    ("120x GPON ONT + OLT Expansion Bundle", "Kisumu LakeNet Systems", "0724118902", 580000, "Proposal"),
    ("10km Aerial Fiber Rollout Materials", "Meru Ridge Telecom", "0711904210", 460000, "Qualified"),
    ("Enterprise Core Router Upgrade (6 Units)", "Nairobi Tech Hub Co-op", "0792301884", 171000, "New"),
]


class Command(BaseCommand):
    help = "Creates sample sales leads owned by the first Sales user (or Admin). Safe to run more than once."

    def handle(self, *args, **options):
        owner = (User.objects.filter(role=User.Role.SALES, is_active=True).first()
                 or User.objects.filter(role=User.Role.SUPER_ADMIN, is_active=True).first())
        if not owner:
            self.stdout.write(self.style.WARNING("No Sales or Admin user found; nothing created."))
            return
        made = sum(Lead.objects.get_or_create(title=t, defaults=dict(prospect_name=p, contact_phone=ph, estimated_value=v,
                                                                      stage=s, owner=owner))[1] for t, p, ph, v, s in SAMPLE)
        self.stdout.write(self.style.SUCCESS(f"{made} sample leads created for {owner.email}."))
