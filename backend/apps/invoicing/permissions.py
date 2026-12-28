from rest_framework.permissions import SAFE_METHODS, BasePermission

from . import services


class CanViewInvoices(BasePermission):
    message = "You do not have access to invoices."

    def has_permission(self, request, view):
        return services.can_view_invoices(request.user)


class InvoiceAccess(BasePermission):
    """Finance, Sales, Admin and Management may read; Management never writes."""

    message = "You do not have permission to change invoices."

    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return services.can_view_invoices(request.user)
        return services.can_work_invoices(request.user) or services.is_admin(request.user)
