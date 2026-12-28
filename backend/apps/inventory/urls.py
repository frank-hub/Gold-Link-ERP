from django.urls import include, path
from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register("categories", views.CategoryViewSet, basename="inventory-category")
router.register("products", views.ProductViewSet, basename="inventory-product")
router.register("movements", views.StockMovementViewSet, basename="inventory-movement")

urlpatterns = [
    path("dashboard/", views.InventoryDashboardView.as_view(), name="inventory-dashboard"),
    path("", include(router.urls)),
]
