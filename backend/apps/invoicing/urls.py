from django.urls import include, path
from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register("customers", views.CustomerViewSet, basename="invoicing-customer")
router.register("invoices", views.InvoiceViewSet, basename="invoicing-invoice")

urlpatterns = [
    path("dashboard/", views.InvoicingDashboardView.as_view(), name="invoicing-dashboard"),
    path("", include(router.urls)),
]
