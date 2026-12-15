from decimal import Decimal

from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.db import transaction
from django.utils import timezone
from rest_framework import serializers

from . import services
from .models import (
    Attendance, Department, Employee, JobRole, LeaveBalance, LeaveRequest, LeaveType,
)

User = get_user_model()


# ------------------------------------------------------------------- reference
class DepartmentSerializer(serializers.ModelSerializer):
    employee_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Department
        fields = ["id", "name", "description", "is_active", "employee_count"]


class JobRoleSerializer(serializers.ModelSerializer):
    department_name = serializers.CharField(source="department.name", read_only=True)

    class Meta:
        model = JobRole
        fields = ["id", "title", "department", "department_name", "is_active"]


class LeaveTypeSerializer(serializers.ModelSerializer):
    class Meta:
        model = LeaveType
        fields = ["id", "name", "annual_allowance", "deducts_balance", "is_active"]


# -------------------------------------------------------------------- employee
class EmployeeSerializer(serializers.ModelSerializer):
    """Read shape for the directory screen: profile + today's attendance + leave balances."""

    email = serializers.EmailField(source="user.email", read_only=True)
    first_name = serializers.CharField(source="user.first_name", read_only=True)
    last_name = serializers.CharField(source="user.last_name", read_only=True)
    full_name = serializers.CharField(read_only=True)
    system_role = serializers.CharField(source="user.role", read_only=True)
    system_role_display = serializers.CharField(source="user.get_role_display", read_only=True)
    is_active = serializers.BooleanField(source="user.is_active", read_only=True)
    department_name = serializers.CharField(source="department.name", read_only=True)
    job_role_title = serializers.CharField(source="job_role.title", read_only=True)
    today_attendance = serializers.SerializerMethodField()
    on_leave_today = serializers.SerializerMethodField()
    leave_balance = serializers.SerializerMethodField()

    class Meta:
        model = Employee
        fields = [
            "id", "staff_id", "email", "first_name", "last_name", "full_name",
            "system_role", "system_role_display", "is_active",
            "phone", "date_of_birth", "hire_date", "status",
            "department", "department_name", "job_role", "job_role_title",
            "today_attendance", "on_leave_today", "leave_balance",
        ]

    def get_on_leave_today(self, obj):
        """True when an approved leave request covers today (the view annotates this in one query)."""
        flag = getattr(obj, "on_leave_today", None)
        if flag is not None:
            return bool(flag)
        today = timezone.localdate()
        return obj.leave_requests.filter(
            status=LeaveRequest.Status.APPROVED, start_date__lte=today, end_date__gte=today
        ).exists()

    def get_today_attendance(self, obj):
        rows = getattr(obj, "today_attendance_list", None)
        if rows is None:
            rows = list(obj.attendance.filter(date=timezone.localdate()))
        if not rows:
            return None
        a = rows[0]
        return {"status": a.status, "check_in": a.check_in, "check_out": a.check_out}

    def get_leave_balance(self, obj):
        balances = getattr(obj, "current_balances", None)
        if balances is None:
            balances = list(obj.leave_balances.filter(year=timezone.localdate().year))
        by_type = {b.leave_type_id: b for b in balances}
        result = []
        for lt in self.context.get("leave_types", []):
            b = by_type.get(lt.id)
            entitled = b.entitled if b else lt.annual_allowance
            used = b.used if b else Decimal("0")
            result.append({
                "leave_type": lt.name,
                "entitled": float(entitled),
                "used": float(used),
                "remaining": float(entitled - used),
            })
        return result


class EmployeeRegisterSerializer(serializers.Serializer):
    email = serializers.EmailField()
    first_name = serializers.CharField(max_length=150)
    last_name = serializers.CharField(max_length=150)
    system_role = serializers.ChoiceField(choices=User.Role.choices)
    department = serializers.PrimaryKeyRelatedField(queryset=Department.objects.filter(is_active=True))
    job_role = serializers.PrimaryKeyRelatedField(queryset=JobRole.objects.filter(is_active=True))
    phone = serializers.CharField(max_length=20, required=False, allow_blank=True)
    date_of_birth = serializers.DateField(required=False, allow_null=True)
    hire_date = serializers.DateField(required=False)
    password = serializers.CharField(write_only=True, required=False, allow_blank=True, trim_whitespace=False)

    def validate_email(self, value):
        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError("A user with this email already exists.")
        return value

    def validate_password(self, value):
        if value:
            validate_password(value)
        return value

    def create(self, validated_data):
        return services.register_employee(by_user=self.context["request"].user, **validated_data)


class EmployeeUpdateSerializer(serializers.ModelSerializer):
    first_name = serializers.CharField(source="user.first_name", required=False, max_length=150)
    last_name = serializers.CharField(source="user.last_name", required=False, max_length=150)

    class Meta:
        model = Employee
        fields = [
            "first_name", "last_name", "phone", "date_of_birth", "hire_date",
            "department", "job_role", "status",
        ]

    @transaction.atomic
    def update(self, instance, validated_data):
        user_data = validated_data.pop("user", {})
        user = instance.user
        for key, value in user_data.items():
            setattr(user, key, value)
        for key, value in validated_data.items():
            setattr(instance, key, value)
        if "status" in validated_data:
            # The employee status is the account switch: suspended/terminated staff cannot log in
            user.is_active = instance.status == Employee.Status.ACTIVE
        instance.full_clean()
        user.save()
        instance.save()
        return instance


class ChangeRoleSerializer(serializers.Serializer):
    system_role = serializers.ChoiceField(choices=User.Role.choices)


# ------------------------------------------------------------------ attendance
class AttendanceSerializer(serializers.ModelSerializer):
    staff_id = serializers.CharField(source="employee.staff_id", read_only=True)
    employee_name = serializers.CharField(source="employee.full_name", read_only=True)
    hours_worked = serializers.FloatField(read_only=True)

    class Meta:
        model = Attendance
        fields = [
            "id", "employee", "staff_id", "employee_name", "date",
            "check_in", "check_out", "hours_worked", "status", "notes",
        ]


class AttendanceActionSerializer(serializers.Serializer):
    employee = serializers.PrimaryKeyRelatedField(
        queryset=Employee.objects.filter(status=Employee.Status.ACTIVE).select_related("user")
    )


# ----------------------------------------------------------------------- leave
class LeaveRequestSerializer(serializers.ModelSerializer):
    staff_id = serializers.CharField(source="employee.staff_id", read_only=True)
    employee_name = serializers.CharField(source="employee.full_name", read_only=True)
    department_name = serializers.CharField(source="employee.department.name", read_only=True)
    leave_type_name = serializers.CharField(source="leave_type.name", read_only=True)
    reviewed_by_name = serializers.SerializerMethodField()
    can_review = serializers.SerializerMethodField()

    class Meta:
        model = LeaveRequest
        fields = [
            "id", "employee", "staff_id", "employee_name", "department_name",
            "leave_type", "leave_type_name", "start_date", "end_date", "days", "reason",
            "status", "reviewed_by_name", "reviewed_at", "review_note", "can_review", "created_at",
        ]

    def get_reviewed_by_name(self, obj):
        if not obj.reviewed_by:
            return None
        return obj.reviewed_by.get_full_name() or obj.reviewed_by.email

    def get_can_review(self, obj):
        """Lets the UI show Approve/Reject only to people who may actually use them."""
        request = self.context.get("request")
        return bool(
            request
            and obj.status == LeaveRequest.Status.PENDING
            and services.can_review_leave(request.user, obj)
        )


class LeaveRequestCreateSerializer(serializers.Serializer):
    employee = serializers.PrimaryKeyRelatedField(
        queryset=Employee.objects.select_related("user"), required=False
    )
    leave_type = serializers.PrimaryKeyRelatedField(queryset=LeaveType.objects.filter(is_active=True))
    start_date = serializers.DateField()
    end_date = serializers.DateField()
    reason = serializers.CharField(required=False, allow_blank=True)

    def validate(self, attrs):
        if "employee" not in attrs:
            # Employees apply for themselves; HR/Admin must say who it is for
            user = self.context["request"].user
            if not hasattr(user, "employee"):
                raise serializers.ValidationError({"employee": "This field is required."})
            attrs["employee"] = user.employee
        if attrs["end_date"] < attrs["start_date"]:
            raise serializers.ValidationError({"end_date": "End date cannot be before start date."})
        return attrs

    def create(self, validated_data):
        return services.submit_leave_request(by_user=self.context["request"].user, **validated_data)


class ReviewSerializer(serializers.Serializer):
    note = serializers.CharField(required=False, allow_blank=True, max_length=255, default="")


class LeaveBalanceSerializer(serializers.ModelSerializer):
    staff_id = serializers.CharField(source="employee.staff_id", read_only=True)
    employee_name = serializers.CharField(source="employee.full_name", read_only=True)
    leave_type_name = serializers.CharField(source="leave_type.name", read_only=True)
    remaining = serializers.DecimalField(max_digits=5, decimal_places=1, read_only=True)

    class Meta:
        model = LeaveBalance
        fields = [
            "id", "employee", "staff_id", "employee_name", "leave_type", "leave_type_name",
            "year", "entitled", "used", "remaining",
        ]