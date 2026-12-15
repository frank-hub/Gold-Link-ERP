import datetime

from django.core.exceptions import PermissionDenied as DjangoPermissionDenied
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import Count, DurationField, Exists, ExpressionWrapper, F, OuterRef, Prefetch, Q, Sum
from django.utils import timezone
from django.utils.dateparse import parse_date
from rest_framework import mixins, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from django.db.models import ProtectedError

from . import services
from .models import Attendance, Department, Employee, JobRole, LeaveBalance, LeaveRequest, LeaveType
from .permissions import CanViewHR, IsHROrAdmin, IsHROrAdminOrReadOnly
from .serializers import (
    AttendanceActionSerializer, AttendanceSerializer, ChangeRoleSerializer, DepartmentSerializer,
    EmployeeRegisterSerializer, EmployeeSerializer, EmployeeUpdateSerializer, JobRoleSerializer,
    LeaveBalanceSerializer, LeaveRequestCreateSerializer, LeaveRequestSerializer,
    LeaveTypeSerializer, ReviewSerializer,
)


# --------------------------------------------------------------------- helpers
class ServiceErrorMixin:
    """services.py raises plain Django exceptions; turn them into proper 400/403 responses."""

    def handle_exception(self, exc):
        if isinstance(exc, DjangoValidationError):
            detail = exc.message_dict if hasattr(exc, "error_dict") else exc.messages
            exc = ValidationError(detail)
        elif isinstance(exc, DjangoPermissionDenied):
            exc = PermissionDenied(str(exc) or None)
        elif isinstance(exc, ProtectedError):
            exc = ValidationError(["This record is in use and cannot be deleted. Deactivate it instead."])
        return super().handle_exception(exc)


def date_param(request, name):
    raw = request.query_params.get(name)
    if not raw:
        return None
    try:
        value = parse_date(raw)
    except ValueError:
        value = None
    if value is None:
        raise ValidationError({name: "Use the format YYYY-MM-DD."})
    return value


# ------------------------------------------------------------------- reference
class DepartmentViewSet(ServiceErrorMixin, viewsets.ModelViewSet):
    serializer_class = DepartmentSerializer
    permission_classes = [IsHROrAdminOrReadOnly]

    def get_queryset(self):
        return Department.objects.annotate(employee_count=Count("employees"))


class JobRoleViewSet(ServiceErrorMixin, viewsets.ModelViewSet):
    serializer_class = JobRoleSerializer
    permission_classes = [IsHROrAdminOrReadOnly]

    def get_queryset(self):
        qs = JobRole.objects.select_related("department")
        department = self.request.query_params.get("department")
        return qs.filter(department_id=department) if department else qs


class LeaveTypeViewSet(ServiceErrorMixin, viewsets.ModelViewSet):
    serializer_class = LeaveTypeSerializer
    permission_classes = [IsHROrAdminOrReadOnly]
    queryset = LeaveType.objects.all()


# -------------------------------------------------------------------- employee
class EmployeeViewSet(
    ServiceErrorMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet,
):
    """No delete: people are set to SUSPENDED or TERMINATED so history is kept."""

    http_method_names = ["get", "post", "patch", "head", "options"]

    def get_permissions(self):
        if self.action == "me":
            return [IsAuthenticated()]
        if self.action in ("list", "retrieve"):
            return [CanViewHR()]  # Management can look
        return [IsHROrAdmin()]  # register, edit, change role: HR/Admin only

    def get_serializer_class(self):
        if self.action == "create":
            return EmployeeRegisterSerializer
        if self.action == "partial_update":
            return EmployeeUpdateSerializer
        if self.action == "change_role":
            return ChangeRoleSerializer
        return EmployeeSerializer

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["leave_types"] = list(LeaveType.objects.filter(is_active=True, deducts_balance=True))
        return context

    def get_queryset(self):
        today = timezone.localdate()
        on_leave_today = LeaveRequest.objects.filter(
            employee=OuterRef("pk"),
            status=LeaveRequest.Status.APPROVED,
            start_date__lte=today,
            end_date__gte=today,
        )
        qs = Employee.objects.select_related("user", "department", "job_role").annotate(
            on_leave_today=Exists(on_leave_today)
        ).prefetch_related(
            Prefetch("attendance", queryset=Attendance.objects.filter(date=today), to_attr="today_attendance_list"),
            Prefetch(
                "leave_balances",
                queryset=LeaveBalance.objects.filter(year=today.year),
                to_attr="current_balances",
            ),
        )
        p = self.request.query_params
        if p.get("department"):
            qs = qs.filter(department_id=p["department"])
        if p.get("status"):
            qs = qs.filter(status=p["status"])
        if p.get("q"):
            q = p["q"]
            qs = qs.filter(
                Q(staff_id__icontains=q) | Q(user__email__icontains=q)
                | Q(user__first_name__icontains=q) | Q(user__last_name__icontains=q)
                | Q(job_role__title__icontains=q)
            )
        return qs

    def _represent(self, employee):
        fresh = self.get_queryset().get(pk=employee.pk)
        return EmployeeSerializer(fresh, context=self.get_serializer_context()).data

    def _guard_admin_target(self, employee):
        if employee.user.role == "SUPER_ADMIN" and not services.is_admin(self.request.user):
            raise DjangoPermissionDenied("Only an administrator can change an administrator's record.")

    def create(self, request, *args, **kwargs):
        serializer = EmployeeRegisterSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        employee = serializer.save()
        return Response(self._represent(employee), status=201)

    def partial_update(self, request, *args, **kwargs):
        employee = self.get_object()
        self._guard_admin_target(employee)
        serializer = EmployeeUpdateSerializer(employee, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(self._represent(employee))

    @action(detail=False, methods=["get"])
    def me(self, request):
        """The signed-in user's own HR profile."""
        if not hasattr(request.user, "employee"):
            return Response({"detail": "No employee profile for this account."}, status=404)
        return Response(self._represent(request.user.employee))

    @action(detail=True, methods=["post"], url_path="change-role")
    def change_role(self, request, pk=None):
        """Change the system permission role. Administrators only."""
        if not services.is_admin(request.user):
            raise DjangoPermissionDenied("Only an administrator can change system roles.")
        employee = self.get_object()
        if employee.user_id == request.user.pk:
            raise DjangoValidationError("You cannot change your own role.")
        serializer = ChangeRoleSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        employee.user.role = serializer.validated_data["system_role"]
        employee.user.save(update_fields=["role"])
        return Response(self._represent(employee))


# ------------------------------------------------------------------ attendance
class AttendanceViewSet(ServiceErrorMixin, viewsets.ReadOnlyModelViewSet):
    serializer_class = AttendanceSerializer

    def get_permissions(self):
        if self.action in ("list", "retrieve", "report"):
            return [CanViewHR()]  # Management can look
        return [IsHROrAdmin()]  # check-in / check-out: HR/Admin only

    def get_queryset(self):
        qs = Attendance.objects.select_related("employee__user")
        p = self.request.query_params
        if p.get("employee"):
            qs = qs.filter(employee_id=p["employee"])
        if p.get("department"):
            qs = qs.filter(employee__department_id=p["department"])
        if p.get("status"):
            qs = qs.filter(status=p["status"])
        if (d := date_param(self.request, "date")):
            qs = qs.filter(date=d)
        if (d := date_param(self.request, "date_from")):
            qs = qs.filter(date__gte=d)
        if (d := date_param(self.request, "date_to")):
            qs = qs.filter(date__lte=d)
        return qs

    @action(detail=False, methods=["post"], url_path="check-in")
    def check_in(self, request):
        s = AttendanceActionSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        record = services.record_check_in(by_user=request.user, employee=s.validated_data["employee"])
        return Response(AttendanceSerializer(record).data, status=201)

    @action(detail=False, methods=["post"], url_path="check-out")
    def check_out(self, request):
        s = AttendanceActionSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        record = services.record_check_out(by_user=request.user, employee=s.validated_data["employee"])
        return Response(AttendanceSerializer(record).data)

    @action(detail=False, methods=["get"])
    def report(self, request):
        """Per-employee totals for a date range (default: the current month)."""
        today = timezone.localdate()
        date_from = date_param(request, "date_from") or today.replace(day=1)
        date_to = date_param(request, "date_to") or today
        qs = Attendance.objects.filter(date__range=(date_from, date_to))
        p = request.query_params
        if p.get("employee"):
            qs = qs.filter(employee_id=p["employee"])
        if p.get("department"):
            qs = qs.filter(employee__department_id=p["department"])

        S = Attendance.Status
        rows = (
            qs.values(
                "employee_id", "employee__staff_id",
                "employee__user__first_name", "employee__user__last_name", "employee__user__email",
            )
            .annotate(
                present=Count("id", filter=Q(status=S.PRESENT)),
                late=Count("id", filter=Q(status=S.LATE)),
                on_leave=Count("id", filter=Q(status=S.ON_LEAVE)),
                absent=Count("id", filter=Q(status=S.ABSENT)),
                worked=Sum(
                    ExpressionWrapper(F("check_out") - F("check_in"), output_field=DurationField()),
                    filter=Q(check_out__isnull=False, check_in__isnull=False),
                ),
            )
            .order_by("employee__staff_id")
        )
        results = []
        for r in rows:
            name = f'{r["employee__user__first_name"]} {r["employee__user__last_name"]}'.strip()
            results.append({
                "employee": r["employee_id"],
                "staff_id": r["employee__staff_id"],
                "employee_name": name or r["employee__user__email"],
                "present": r["present"], "late": r["late"],
                "on_leave": r["on_leave"], "absent": r["absent"],
                "total_hours": round(r["worked"].total_seconds() / 3600, 2) if r["worked"] else 0,
            })
        return Response({"date_from": date_from, "date_to": date_to, "results": results})


# ----------------------------------------------------------------------- leave
class LeaveRequestViewSet(
    ServiceErrorMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    viewsets.GenericViewSet,
):
    """HR, Admin and Management see everything; everyone else sees only their own requests."""

    permission_classes = [IsAuthenticated]

    def get_serializer_class(self):
        if self.action == "create":
            return LeaveRequestCreateSerializer
        return LeaveRequestSerializer

    def get_queryset(self):
        qs = LeaveRequest.objects.select_related(
            "employee__user", "employee__department", "leave_type", "reviewed_by"
        )
        if not services.can_view_hr(self.request.user):
            qs = qs.filter(employee__user=self.request.user)
        p = self.request.query_params
        if p.get("status"):
            qs = qs.filter(status=p["status"].upper())
        if p.get("employee"):
            qs = qs.filter(employee_id=p["employee"])
        if p.get("leave_type"):
            qs = qs.filter(leave_type_id=p["leave_type"])
        if (d := date_param(self.request, "date_from")):
            qs = qs.filter(end_date__gte=d)
        if (d := date_param(self.request, "date_to")):
            qs = qs.filter(start_date__lte=d)
        return qs

    def create(self, request, *args, **kwargs):
        serializer = LeaveRequestCreateSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        leave = serializer.save()
        return Response(LeaveRequestSerializer(leave, context={"request": request}).data, status=201)

    def _review(self, request, fn):
        leave = self.get_object()
        s = ReviewSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        leave = fn(by_user=request.user, leave=leave, note=s.validated_data["note"])
        return Response(LeaveRequestSerializer(leave, context={"request": request}).data)

    @action(detail=True, methods=["post"])
    def approve(self, request, pk=None):
        return self._review(request, services.approve_leave)

    @action(detail=True, methods=["post"])
    def reject(self, request, pk=None):
        return self._review(request, services.reject_leave)


class LeaveBalanceViewSet(ServiceErrorMixin, viewsets.ReadOnlyModelViewSet):
    serializer_class = LeaveBalanceSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        qs = LeaveBalance.objects.select_related("employee__user", "leave_type")
        if not services.can_view_hr(self.request.user):
            qs = qs.filter(employee__user=self.request.user)
        p = self.request.query_params
        qs = qs.filter(year=int(p["year"]) if p.get("year", "").isdigit() else timezone.localdate().year)
        if p.get("employee"):
            qs = qs.filter(employee_id=p["employee"])
        return qs


# ------------------------------------------------------------------- dashboard
class DashboardView(ServiceErrorMixin, APIView):
    permission_classes = [CanViewHR]

    def get(self, request):
        today = timezone.localdate()
        active = Employee.objects.filter(status=Employee.Status.ACTIVE)
        headcount = active.count()
        today_rows = Attendance.objects.filter(date=today, employee__in=active)
        checked_in = today_rows.filter(check_in__isnull=False)
        present = checked_in.count()
        late = checked_in.filter(status=Attendance.Status.LATE).count()
        on_leave_ids = set(
            LeaveRequest.objects.filter(
                status=LeaveRequest.Status.APPROVED, start_date__lte=today, end_date__gte=today
            ).values_list("employee_id", flat=True)
        )
        on_leave = active.filter(pk__in=on_leave_ids).count()
        absent = max(headcount - present - on_leave, 0)

        by_department = list(
            active.values("department_id", name=F("department__name"))
            .annotate(headcount=Count("id"))
            .order_by("name")
        )
        return Response({
            "date": today,
            "headcount": headcount,
            "present_today": present,
            "late_today": late,
            "on_leave_today": on_leave,
            "absent_today": absent,
            "pending_leave_requests": LeaveRequest.objects.filter(status=LeaveRequest.Status.PENDING).count(),
            "by_department": by_department,
        })