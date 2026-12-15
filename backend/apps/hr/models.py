import datetime
from decimal import Decimal

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import F, Q


def count_working_days(start: datetime.date, end: datetime.date) -> int:
    """Inclusive Mon-Fri count. Public holidays can be layered on later."""
    days, d = 0, start
    while d <= end:
        if d.weekday() < 5:
            days += 1
        d += datetime.timedelta(days=1)
    return days


class TimeStamped(models.Model):
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


# --------------------------------------------------------------- organisation
class Department(TimeStamped):
    name = models.CharField(max_length=100, unique=True)
    description = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class JobRole(TimeStamped):
    """A job title inside a department, e.g. 'Finance Officer' in 'Finance & Admin'.
    Not the same thing as User.role, which controls system permissions."""

    title = models.CharField(max_length=100)
    department = models.ForeignKey(Department, on_delete=models.PROTECT, related_name="job_roles")
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["department__name", "title"]
        constraints = [
            models.UniqueConstraint(fields=["department", "title"], name="uniq_job_role_per_department")
        ]

    def __str__(self):
        return f"{self.title} ({self.department})"


# ------------------------------------------------------------------- employee
class Employee(TimeStamped):
    class Status(models.TextChoices):
        ACTIVE = "ACTIVE", "Active"
        SUSPENDED = "SUSPENDED", "Suspended"
        TERMINATED = "TERMINATED", "Terminated"

    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="employee")
    staff_id = models.CharField(max_length=20, unique=True, null=True, blank=True, editable=False)
    phone = models.CharField(max_length=20, blank=True)
    date_of_birth = models.DateField(null=True, blank=True)
    hire_date = models.DateField(default=datetime.date.today)
    department = models.ForeignKey(Department, on_delete=models.PROTECT, related_name="employees")
    job_role = models.ForeignKey(JobRole, on_delete=models.PROTECT, related_name="employees")
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.ACTIVE)

    class Meta:
        ordering = ["staff_id"]

    def __str__(self):
        return f"{self.staff_id} {self.full_name}"

    @property
    def full_name(self):
        return self.user.get_full_name() or self.user.email

    def clean(self):
        if self.job_role_id and self.department_id and self.job_role.department_id != self.department_id:
            raise ValidationError({"job_role": "Job role does not belong to the selected department."})

    def save(self, *args, **kwargs):
        creating = self.pk is None
        super().save(*args, **kwargs)
        if creating and not self.staff_id:
            # GLN-001, GLN-002 ... derived from the PK, so it cannot collide
            self.staff_id = f"GLN-{self.pk:03d}"
            super().save(update_fields=["staff_id"])


# ------------------------------------------------------------------ attendance
class Attendance(TimeStamped):
    class Status(models.TextChoices):
        PRESENT = "PRESENT", "Present"
        LATE = "LATE", "Late"
        ABSENT = "ABSENT", "Absent"
        ON_LEAVE = "ON_LEAVE", "On leave"

    employee = models.ForeignKey(Employee, on_delete=models.CASCADE, related_name="attendance")
    date = models.DateField()
    check_in = models.DateTimeField(null=True, blank=True)
    check_out = models.DateTimeField(null=True, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PRESENT)
    notes = models.CharField(max_length=255, blank=True)
    recorded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    class Meta:
        ordering = ["-date", "employee__staff_id"]
        constraints = [
            models.UniqueConstraint(fields=["employee", "date"], name="one_attendance_row_per_day"),
            models.CheckConstraint(
                condition=Q(check_out__isnull=True)
                | Q(check_in__isnull=True)
                | Q(check_out__gte=F("check_in")),
                name="check_out_not_before_check_in",
            ),
        ]

    def __str__(self):
        return f"{self.employee.staff_id} {self.date} {self.status}"

    @property
    def hours_worked(self):
        if self.check_in and self.check_out:
            return round((self.check_out - self.check_in).total_seconds() / 3600, 2)
        return None


# ----------------------------------------------------------------------- leave
class LeaveType(TimeStamped):
    name = models.CharField(max_length=50, unique=True)  # Annual, Sick, Compassionate...
    annual_allowance = models.DecimalField(max_digits=5, decimal_places=1, default=Decimal("21"))
    deducts_balance = models.BooleanField(default=True)
    is_active = models.BooleanField(default=True)

    def __str__(self):
        return self.name


class LeaveBalance(TimeStamped):
    employee = models.ForeignKey(Employee, on_delete=models.CASCADE, related_name="leave_balances")
    leave_type = models.ForeignKey(LeaveType, on_delete=models.PROTECT, related_name="balances")
    year = models.PositiveSmallIntegerField()
    entitled = models.DecimalField(max_digits=5, decimal_places=1)
    used = models.DecimalField(max_digits=5, decimal_places=1, default=Decimal("0"))

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["employee", "leave_type", "year"], name="one_leave_balance_per_year")
        ]

    def __str__(self):
        return f"{self.employee.staff_id} {self.leave_type} {self.year}: {self.remaining} left"

    @property
    def remaining(self):
        return self.entitled - self.used

    @classmethod
    def get_or_create_for(cls, employee, leave_type, year):
        balance, _ = cls.objects.get_or_create(
            employee=employee,
            leave_type=leave_type,
            year=year,
            defaults={"entitled": leave_type.annual_allowance},
        )
        return balance


class LeaveRequest(TimeStamped):
    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        APPROVED = "APPROVED", "Approved"
        REJECTED = "REJECTED", "Rejected"

    employee = models.ForeignKey(Employee, on_delete=models.CASCADE, related_name="leave_requests")
    leave_type = models.ForeignKey(LeaveType, on_delete=models.PROTECT, related_name="requests")
    start_date = models.DateField()
    end_date = models.DateField()
    days = models.DecimalField(max_digits=5, decimal_places=1, editable=False)
    reason = models.TextField(blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)

    submitted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+"
    )
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    review_note = models.CharField(max_length=255, blank=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(condition=Q(end_date__gte=F("start_date")), name="leave_end_not_before_start")
        ]

    def __str__(self):
        return f"{self.employee.staff_id} {self.leave_type} {self.start_date}..{self.end_date} [{self.status}]"

    def save(self, *args, **kwargs):
        if self.start_date and self.end_date:
            self.days = Decimal(count_working_days(self.start_date, self.end_date))
        super().save(*args, **kwargs)