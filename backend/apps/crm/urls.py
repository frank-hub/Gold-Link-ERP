from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register("customers", views.CustomerViewSet, basename="crm-customer")
router.register("leads", views.LeadViewSet, basename="crm-lead")
urlpatterns = router.urls
