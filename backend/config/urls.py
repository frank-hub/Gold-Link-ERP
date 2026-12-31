from django.contrib import admin
from django.urls import include, path
from rest_framework_simplejwt.views import (
    TokenObtainPairView,
    TokenRefreshView,
)
from drf_spectacular.views import (
    SpectacularAPIView,
    SpectacularSwaggerView,
)

urlpatterns = [
    path("admin/", admin.site.urls),

    # Authentication
    path("api/v1/auth/token/", TokenObtainPairView.as_view(), name="token_obtain_pair"),
    path("api/v1/auth/token/refresh/", TokenRefreshView.as_view(), name="token_refresh"),


    # Accounts module
    path("api/v1/", include("apps.accounts.urls")),

    # HR module
    path("api/v1/hr/", include("apps.hr.urls")),

    # Inventory module
    path("api/v1/inventory/", include("apps.inventory.urls")),

    # Invoicing module
    path("api/v1/invoicing/", include("apps.invoicing.urls")),

    # CRM module
    path("api/v1/crm/", include("apps.crm.urls")),

    # Marketing module
    path("api/v1/marketing/", include("apps.marketing.urls")),

    # Dashboard module
    path("api/v1/dashboard/", include("apps.dashboard.urls")),
    
    # API documentation
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path(
        "api/docs/",
        SpectacularSwaggerView.as_view(url_name="schema"),
        name="swagger-ui",
    ),
]