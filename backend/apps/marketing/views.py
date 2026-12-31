from html import escape

from django.http import HttpResponse
from django.views.decorators.csrf import csrf_exempt
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import SAFE_METHODS, AllowAny, BasePermission
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.invoicing.views import ServiceErrorMixin

from . import services
from .models import Campaign
from .serializers import CampaignSerializer, CampaignWriteSerializer, TestEmailSerializer, TestSmsSerializer

BATCH_FROM_BUTTON = 25


class MarketingAccess(BasePermission):
    message = "You do not have access to marketing."

    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return services.can_view_marketing(request.user)
        return services.can_manage_marketing(request.user)


class CampaignViewSet(ServiceErrorMixin, viewsets.GenericViewSet):
    permission_classes = [MarketingAccess]
    serializer_class = CampaignSerializer

    def get_queryset(self):
        return Campaign.objects.select_related("created_by")

    def _out(self, campaign, code=status.HTTP_200_OK, extra=None):
        data = self.get_serializer(self.get_queryset().get(pk=campaign.pk)).data
        return Response({**data, **(extra or {})}, status=code)

    def list(self, request):
        return Response(self.get_serializer(self.get_queryset(), many=True).data)

    def create(self, request):
        s = CampaignWriteSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        campaign = services.launch_campaign(by_user=request.user, **s.validated_data)
        return self._out(campaign, status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="send-batch")
    def send_batch(self, request, pk=None):
        campaign = self.get_object()
        services._require_manage(request.user)
        result = services.send_batch(campaign, limit=BATCH_FROM_BUTTON)
        return self._out(campaign, extra={"batch": result})

    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        return self._out(services.cancel_campaign(by_user=request.user, campaign=self.get_object()))


class SegmentsView(APIView):
    permission_classes = [MarketingAccess]

    def get(self, request):
        return Response(services.segment_counts())


class TestEmailView(ServiceErrorMixin, APIView):
    permission_classes = [MarketingAccess]

    def post(self, request):
        s = TestEmailSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        sent = services.send_test(by_user=request.user, **s.validated_data)
        return Response({"sent": sent, "to": request.user.email})


class TestSmsView(ServiceErrorMixin, APIView):
    permission_classes = [MarketingAccess]

    def post(self, request):
        s = TestSmsSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        number = services.send_test_sms(by_user=request.user, **s.validated_data)
        return Response({"sent": True, "to": number})


PAGE = """<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title}</title></head><body style="font-family:Arial,sans-serif;background:#f1f5f9;margin:0;padding:48px 16px;color:#0f233a">
<div style="max-width:440px;margin:0 auto;background:#fff;border-radius:10px;padding:28px">{body}</div></body></html>"""


@csrf_exempt
def unsubscribe_page(request):
    """Public. GET shows a confirm button, POST unsubscribes (also what mail apps' one-click unsubscribe sends)."""
    email = services.email_from_token(request.GET.get("t", ""))
    if not email:
        return HttpResponse(PAGE.format(title="Link not valid", body="<h2>This link is not valid</h2><p>It may have been copied incorrectly.</p>"), status=400)
    if request.method == "POST":
        services.unsubscribe(email)
        return HttpResponse(PAGE.format(title="Unsubscribed", body=f"<h2>You are unsubscribed</h2><p>{escape(email)} will no longer receive campaign emails.</p>"))
    body = (f"<h2>Unsubscribe</h2><p>Stop campaign emails to <b>{escape(email)}</b>?</p>"
            f'<form method="post"><button style="background:#124273;color:#fff;border:0;padding:10px 18px;border-radius:6px;font-size:14px">Yes, unsubscribe me</button></form>')
    return HttpResponse(PAGE.format(title="Unsubscribe", body=body))
