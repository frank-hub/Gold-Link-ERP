from django.urls import path
from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register("campaigns", views.CampaignViewSet, basename="campaign")
urlpatterns = [
    path("segments/", views.SegmentsView.as_view(), name="segments"),
    path("test-email/", views.TestEmailView.as_view(), name="test-email"),
    path("test-sms/", views.TestSmsView.as_view(), name="test-sms"),
    path("unsubscribe/", views.unsubscribe_page, name="unsubscribe"),
    *router.urls,
]
