"""
python manage.py seed_hr

Creates the starting departments, job roles and leave types that the React app expects.
Safe to run more than once: existing rows are left exactly as they are, so anything you have
edited in /admin/ is not overwritten.
"""
from decimal import Decimal

from django.core.management.base import BaseCommand
from django.db import transaction

from apps.hr.models import Department, JobRole, LeaveType

DEPARTMENTS = {
    "Sales & Commercial": ["Sales Representative", "Senior Sales Representative", "Account Executive"],
    "Warehouse & Logistics": ["Inventory Officer", "Dispatch Coordinator"],
    "Finance & Admin": ["Finance Officer"],
    "Human Resources": ["HR Officer"],
    "Marketing": ["Marketing Officer"],
}

# name, yearly allowance, comes off the employee's leave balance?
LEAVE_TYPES = [
    ("Annual", Decimal("21"), True),
    ("Sick", Decimal("14"), False),
    ("Compassionate", Decimal("5"), False),
]


class Command(BaseCommand):
    help = "Create the starting departments, job roles and leave types (safe to run repeatedly)."

    @transaction.atomic
    def handle(self, *args, **options):
        created = {"departments": 0, "job roles": 0, "leave types": 0}

        for dept_name, titles in DEPARTMENTS.items():
            dept, was_new = Department.objects.get_or_create(name=dept_name)
            created["departments"] += was_new
            for title in titles:
                _, was_new = JobRole.objects.get_or_create(department=dept, title=title)
                created["job roles"] += was_new

        for name, allowance, deducts in LEAVE_TYPES:
            _, was_new = LeaveType.objects.get_or_create(
                name=name, defaults={"annual_allowance": allowance, "deducts_balance": deducts}
            )
            created["leave types"] += was_new

        summary = ", ".join(f"{count} {label}" for label, count in created.items())
        self.stdout.write(self.style.SUCCESS(f"Created: {summary}."))