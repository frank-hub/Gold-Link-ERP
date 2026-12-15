from django.urls import include, path
from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register("departments", views.DepartmentViewSet, basename="department")
router.register("job-roles", views.JobRoleViewSet, basename="job-role")
router.register("employees", views.EmployeeViewSet, basename="employee")
router.register("attendance", views.AttendanceViewSet, basename="attendance")
router.register("leave-types", views.LeaveTypeViewSet, basename="leave-type")
router.register("leave-requests", views.LeaveRequestViewSet, basename="leave-request")
router.register("leave-balances", views.LeaveBalanceViewSet, basename="leave-balance")

urlpatterns = [
    path("dashboard/", views.DashboardView.as_view(), name="hr-dashboard"),
    path("", include(router.urls)),
]