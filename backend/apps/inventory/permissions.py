from rest_framework.permissions import SAFE_METHODS, BasePermission

from . import services


class CanViewInventory(BasePermission):
    message = "You do not have access to inventory."

    def has_permission(self, request, view):
        return services.can_view_inventory(request.user)


class InventoryManageOrReadOnly(BasePermission):
    """Roles that can see stock may read; only the inventory officer / admin may write."""

    message = "Only the inventory officer or an administrator can change inventory."

    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return services.can_view_inventory(request.user)
        return services.can_manage_inventory(request.user)
