"""
Business rules for the HR module. Views/serializers should call these functions
instead of touching models directly, so the rules live in one place.

Permission rules
- HR and SUPER_ADMIN manage employees, departments, roles and attendance.
- MANAGEMENT can view the HR directory, attendance, leave and dashboard (read-only).
- Leave can be submitted by the employee (own only) or by HR/SUPER_ADMIN for anyone.
- Leave is reviewed by HR or SUPER_ADMIN, except:
    * an HR officer's leave can only be reviewed by SUPER_ADMIN
    * a SUPER_ADMIN may review their own leave
"""
import datetime

from django.contrib.auth import get_user_model
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.db.models import F, Q
from django.utils import timezone

from apps.accounts.services import send_invite_email_safely

from .models import Attendance, Employee, LeaveBalance, LeaveRequest

User = get_user_model()

WORK_START = datetime.time(8, 30)  # check-ins after this are marked LATE


# ----------------------------------------------------------------- permissions
def is_admin(user) -> bool:
    return user.is_authenticated and user.role == User.Role.SUPER_ADMIN


def can_manage_hr(user) -> bool:
    return user.is_authenticated and user.role in (User.Role.SUPER_ADMIN, User.Role.HR)


def can_view_hr(user) -> bool:
    """HR and Admin manage HR data; Management may look (read-only) but never change anything."""
    return user.is_authenticated and user.role in (
        User.Role.SUPER_ADMIN, User.Role.HR, User.Role.MANAGEMENT
    )


def require_hr(user):
    if not can_manage_hr(user):
        raise PermissionDenied("Only HR or an administrator can do this.")


def can_review_leave(user, leave: LeaveRequest) -> bool:
    if not can_manage_hr(user):
        return False
    if leave.employee.user.role == User.Role.HR:
        return is_admin(user)  # HR leave goes to an admin
    return True


# -------------------------------------------------------------------- employee
@transaction.atomic
def register_employee(*, by_user, email, first_name, last_name, system_role,
                      department, job_role, password=None, **profile_fields) -> Employee:
    """Creates the login (User) and the HR profile (Employee) together."""
    require_hr(by_user)
    # HR must not be able to mint administrators
    if system_role == User.Role.SUPER_ADMIN and not is_admin(by_user):
        raise PermissionDenied("Only an administrator can create another administrator.")

    user = User.objects.create_user(
        email=email, password=password, first_name=first_name, last_name=last_name, role=system_role
    )
    if not password:
        user.set_unusable_password()  # employee sets a password via an invite/reset email
        user.save(update_fields=["password"])

    employee = Employee(user=user, department=department, job_role=job_role, **profile_fields)
    employee.full_clean()
    employee.save()
    if not password:
        # Only after the transaction commits, so a rolled-back registration never emails anyone
        transaction.on_commit(lambda: send_invite_email_safely(user))
    return employee


@transaction.atomic
def delete_employee(*, by_user, employee: Employee) -> None:
    """
    Remove a staff record AND its login. Meant for mistakes (duplicates, wrong person), so it is refused
    once the person has any history: attendance, leave, or actions they performed for others.
    Real leavers should be set to TERMINATED instead, which blocks the login and keeps the records.
    """
    require_hr(by_user)
    user = employee.user
    if user.pk == by_user.pk:
        raise ValidationError("You cannot delete your own record.")

    reasons = []
    if Attendance.objects.filter(employee=employee).exists():
        reasons.append("attendance records")
    if LeaveRequest.objects.filter(employee=employee).exists():
        reasons.append("leave requests")
    if (
        Attendance.objects.filter(recorded_by=user).exists()
        or LeaveRequest.objects.filter(Q(submitted_by=user) | Q(reviewed_by=user)).exists()
    ):
        reasons.append("attendance or leave actions they carried out for other staff")
    if reasons:
        raise ValidationError(
            f"{employee.full_name} has {' and '.join(reasons)}, so they cannot be deleted. "
            "Set their status to Terminated instead: that blocks their login and keeps the records."
        )

    employee.delete()  # first: Employee.user is PROTECTed
    user.delete()


# ------------------------------------------------------------------ attendance
@transaction.atomic
def record_check_in(*, by_user, employee: Employee, at=None) -> Attendance:
    require_hr(by_user)
    at = timezone.localtime(at or timezone.now())
    record, _ = Attendance.objects.select_for_update().get_or_create(employee=employee, date=at.date())
    if record.check_in:
        raise ValidationError(f"{employee.full_name} is already checked in today.")
    record.check_in = at
    record.status = Attendance.Status.LATE if at.time() > WORK_START else Attendance.Status.PRESENT
    record.recorded_by = by_user
    record.save()
    return record


@transaction.atomic
def record_check_out(*, by_user, employee: Employee, at=None) -> Attendance:
    require_hr(by_user)
    at = timezone.localtime(at or timezone.now())
    try:
        record = Attendance.objects.select_for_update().get(employee=employee, date=at.date())
    except Attendance.DoesNotExist:
        raise ValidationError(f"{employee.full_name} has not been checked in today.")
    if not record.check_in:
        raise ValidationError(f"{employee.full_name} has not been checked in today.")
    if record.check_out:
        raise ValidationError(f"{employee.full_name} is already checked out today.")
    if at < record.check_in:
        raise ValidationError("Check-out cannot be before check-in.")
    record.check_out = at
    record.recorded_by = by_user
    record.save()
    return record


# ----------------------------------------------------------------------- leave
@transaction.atomic
def submit_leave_request(*, by_user, employee: Employee, leave_type, start_date, end_date, reason="") -> LeaveRequest:
    if not (can_manage_hr(by_user) or employee.user_id == by_user.pk):
        raise PermissionDenied("You can only submit leave for yourself.")
    if employee.status != Employee.Status.ACTIVE:
        raise ValidationError("Only active employees can request leave.")
    if end_date < start_date:
        raise ValidationError("End date cannot be before start date.")

    overlap = LeaveRequest.objects.filter(
        employee=employee,
        status__in=[LeaveRequest.Status.PENDING, LeaveRequest.Status.APPROVED],
        start_date__lte=end_date,
        end_date__gte=start_date,
    )
    if overlap.exists():
        raise ValidationError("These dates overlap an existing pending or approved request.")

    leave = LeaveRequest(
        employee=employee, leave_type=leave_type, start_date=start_date, end_date=end_date,
        reason=reason, submitted_by=by_user,
    )
    leave.save()  # computes .days
    if leave.days == 0:
        raise ValidationError("The selected dates contain no working days.")

    if leave_type.deducts_balance:
        balance = LeaveBalance.get_or_create_for(employee, leave_type, start_date.year)
        if leave.days > balance.remaining:
            raise ValidationError(f"Insufficient balance: {balance.remaining} day(s) remaining.")
    return leave


def _lock_reviewable(by_user, leave: LeaveRequest) -> LeaveRequest:
    leave = LeaveRequest.objects.select_for_update().select_related("employee__user", "leave_type").get(pk=leave.pk)
    if leave.status != LeaveRequest.Status.PENDING:
        raise ValidationError("Only pending requests can be reviewed.")
    if not can_review_leave(by_user, leave):
        raise PermissionDenied("You are not authorised to review this request.")
    return leave


def _finish(leave, status, by_user, note):
    leave.status = status
    leave.reviewed_by = by_user
    leave.reviewed_at = timezone.now()
    leave.review_note = note
    leave.save(update_fields=["status", "reviewed_by", "reviewed_at", "review_note", "updated_at"])
    from apps.notifications import notify
    transaction.on_commit(lambda: notify.leave_decision(leave.pk))
    return leave


@transaction.atomic
def approve_leave(*, by_user, leave: LeaveRequest, note="") -> LeaveRequest:
    leave = _lock_reviewable(by_user, leave)
    if leave.leave_type.deducts_balance:
        balance = LeaveBalance.get_or_create_for(leave.employee, leave.leave_type, leave.start_date.year)
        balance = LeaveBalance.objects.select_for_update().get(pk=balance.pk)
        if leave.days > balance.remaining:
            raise ValidationError(f"Insufficient balance: {balance.remaining} day(s) remaining.")
        balance.used = F("used") + leave.days
        balance.save(update_fields=["used", "updated_at"])
    return _finish(leave, LeaveRequest.Status.APPROVED, by_user, note)


@transaction.atomic
def reject_leave(*, by_user, leave: LeaveRequest, note="") -> LeaveRequest:
    leave = _lock_reviewable(by_user, leave)
    return _finish(leave, LeaveRequest.Status.REJECTED, by_user, note)
