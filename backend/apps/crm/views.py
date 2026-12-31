from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import SAFE_METHODS, BasePermission
from rest_framework.response import Response

from apps.invoicing.views import ServiceErrorMixin

from . import services
from .serializers import (ConvertSerializer, CustomerSerializer, CustomerWriteSerializer, LeadSerializer,
                          LeadWriteSerializer)


class CustomerAccess(BasePermission):
    message = "You do not have access to customers."

    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return services.can_view_customers(request.user)
        return services.can_manage_crm(request.user)


class LeadAccess(BasePermission):
    message = "You do not have access to sales leads."

    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return services.can_view_leads(request.user)
        return services.can_manage_crm(request.user)


class SmsOptOutAccess(BasePermission):
    message = "You cannot change SMS opt-outs."

    def has_permission(self, request, view):
        if services.can_manage_crm(request.user):
            return True
        try:
            from apps.marketing.services import can_manage_marketing
        except ImportError:
            return False
        return can_manage_marketing(request.user)


def opted_out_emails() -> set:
    try:
        from apps.marketing.services import opted_out_emails as fn
    except ImportError:  # marketing not installed
        return set()
    return fn()


def opted_out_phones() -> set:
    try:
        from apps.marketing.services import opted_out_phones as fn
    except ImportError:
        return set()
    return fn()


class CustomerViewSet(ServiceErrorMixin, viewsets.GenericViewSet):
    permission_classes = [CustomerAccess]
    serializer_class = CustomerSerializer

    def get_queryset(self):
        return services.customers_with_stats(self.request.user)

    def get_serializer_context(self):
        return {**super().get_serializer_context(), "opted_out": opted_out_emails(), "sms_opted_out": opted_out_phones()}

    def _out(self, pk, code=status.HTTP_200_OK):
        return Response(self.get_serializer(self.get_queryset().get(pk=pk)).data, status=code)

    def list(self, request):
        return Response(self.get_serializer(self.get_queryset(), many=True).data)

    def retrieve(self, request, pk=None):
        return self._out(self.get_object().pk)

    def create(self, request):
        s = CustomerWriteSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        customer = services.create_customer(by_user=request.user, **s.validated_data)
        return self._out(customer.pk, status.HTTP_201_CREATED)

    def partial_update(self, request, pk=None):
        s = CustomerWriteSerializer(data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        customer = services.update_customer(by_user=request.user, customer=self.get_object(), **s.validated_data)
        return self._out(customer.pk)

    def get_permissions(self):
        if self.action in ("sms_opt_out", "sms_opt_in"):
            return [SmsOptOutAccess()]  # Marketing also handles "stop texting me" calls
        return super().get_permissions()

    def _set_sms(self, request, opted_out: bool):
        from apps.marketing import services as marketing

        customer = self.get_object()
        marketing.set_sms_opt_out(by_user=request.user, phone=customer.phone, opted_out=opted_out)
        return self._out(customer.pk)

    @action(detail=True, methods=["post"], url_path="sms-opt-out")
    def sms_opt_out(self, request, pk=None):
        return self._set_sms(request, True)

    @action(detail=True, methods=["post"], url_path="sms-opt-in")
    def sms_opt_in(self, request, pk=None):
        return self._set_sms(request, False)

    @action(detail=True, methods=["post"])
    def deactivate(self, request, pk=None):
        return self._out(services.set_customer_active(by_user=request.user, customer=self.get_object(), active=False).pk)

    @action(detail=True, methods=["post"])
    def reactivate(self, request, pk=None):
        return self._out(services.set_customer_active(by_user=request.user, customer=self.get_object(), active=True).pk)


class LeadViewSet(ServiceErrorMixin, viewsets.GenericViewSet):
    permission_classes = [LeadAccess]
    serializer_class = LeadSerializer

    def get_queryset(self):
        return services.visible_leads(self.request.user)

    def _out(self, lead, code=status.HTTP_200_OK):
        return Response(self.get_serializer(self.get_queryset().get(pk=lead.pk)).data, status=code)

    def list(self, request):
        return Response(self.get_serializer(self.get_queryset(), many=True).data)

    def create(self, request):
        s = LeadWriteSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        data = dict(s.validated_data)
        customer = data.pop("customer", None)
        lead = services.create_lead(by_user=request.user, **data)
        if customer is not None:
            lead = services.update_lead(by_user=request.user, lead=lead, customer=customer)
        return self._out(lead, status.HTTP_201_CREATED)

    def partial_update(self, request, pk=None):
        s = LeadWriteSerializer(data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        data = dict(s.validated_data)
        kwargs = {"customer": data.pop("customer")} if "customer" in data else {}
        lead = services.update_lead(by_user=request.user, lead=self.get_object(), **kwargs, **data)
        return self._out(lead)

    @action(detail=True, methods=["post"])
    def convert(self, request, pk=None):
        s = ConvertSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        lead = self.get_object()
        services.convert_lead(by_user=request.user, lead=lead, customer_type=s.validated_data["customer_type"])
        return self._out(lead)
