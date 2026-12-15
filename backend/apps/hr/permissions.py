from rest_framework.permissions import SAFE_METHODS, BasePermission

from . import services


class IsHROrAdmin(BasePermission):
    """HR officers and Super Administrators only."""

    message = "Only HR or an administrator can do this."

    def has_permission(self, request, view):
        return services.can_manage_hr(request.user)


class IsHROrAdminOrReadOnly(BasePermission):
    """Any signed-in user may read; only HR/Admin may write (reference data like departments)."""

    message = "Only HR or an administrator can change this."

    def has_permission(self, request, view):
        if not (request.user and request.user.is_authenticated):
            return False
        if request.method in SAFE_METHODS:
            return True
        return services.can_manage_hr(request.user)


class CanViewHR(BasePermission):
    """HR, Admin and Management may read HR data. Writes use IsHROrAdmin."""

    message = "You do not have access to HR records."

    def has_permission(self, request, view):
        return services.can_view_hr(request.user)