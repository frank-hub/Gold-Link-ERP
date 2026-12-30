from django.core.exceptions import PermissionDenied as DjangoPermissionDenied
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import F, Sum
from django.utils import timezone
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from . import services
from .models import Customer, Invoice
from .permissions import CanViewInvoices, InvoiceAccess
from .serializers import (CancelSerializer, CustomerSerializer, InvoiceSerializer, InvoiceWriteSerializer,
                          IssueSerializer, PaymentInputSerializer, PaymentSerializer, PosSaleSerializer)


class ServiceErrorMixin:
    def handle_exception(self, exc):
        if isinstance(exc, DjangoValidationError):
            detail = exc.message_dict if hasattr(exc, "error_dict") else exc.messages
            exc = ValidationError(detail)
        elif isinstance(exc, DjangoPermissionDenied):
            exc = PermissionDenied(str(exc) or None)
        return super().handle_exception(exc)


class CustomerViewSet(ServiceErrorMixin, viewsets.ReadOnlyModelViewSet):
    """Read-only for now: the CRM module will own customers. Sample customers come from seed_invoicing."""

    permission_classes = [CanViewInvoices]
    serializer_class = CustomerSerializer

    def get_queryset(self):
        return Customer.objects.filter(is_active=True, is_walk_in=False)


class InvoiceViewSet(ServiceErrorMixin, viewsets.GenericViewSet, mixins.ListModelMixin, mixins.RetrieveModelMixin):
    permission_classes = [InvoiceAccess]
    serializer_class = InvoiceSerializer

    def get_queryset(self):
        qs = services.visible_invoices(self.request.user)
        if self.action == "list" and self.request.query_params.get("source") != "all":
            qs = qs.exclude(source=Invoice.Source.POS)  # till sales live on the POS screen, not in this list
        label = self.request.query_params.get("status")
        return services.filter_by_status(qs, label) if label else qs

    def _out(self, invoice, code=status.HTTP_200_OK):
        fresh = services.visible_invoices(self.request.user).get(pk=invoice.pk)  # re-read: no stale caches
        return Response(self.get_serializer(fresh).data, status=code)

    def create(self, request, *args, **kwargs):
        s = InvoiceWriteSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        invoice = services.create_invoice(by_user=request.user, customer=d["customer"], items=d["items"],
                                          due_date=d["due_date"], discount=d["discount"], issue=d["issue"],
                                          send_email=d["send_email"])
        return self._out(invoice, status.HTTP_201_CREATED)

    def partial_update(self, request, *args, **kwargs):
        invoice = self.get_object()
        s = InvoiceWriteSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        invoice = services.save_draft(by_user=request.user, invoice=invoice, customer=d["customer"],
                                      items=d["items"], due_date=d["due_date"], discount=d["discount"])
        if d["issue"]:
            invoice = services.issue_invoice(by_user=request.user, invoice=invoice, send_email=d["send_email"])
        return self._out(invoice)

    update = partial_update

    def destroy(self, request, *args, **kwargs):
        services.delete_draft(by_user=request.user, invoice=self.get_object())
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["post"])
    def issue(self, request, pk=None):
        s = IssueSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        invoice = services.issue_invoice(by_user=request.user, invoice=self.get_object(),
                                         send_email=s.validated_data["send_email"])
        return self._out(invoice)

    @action(detail=True, methods=["post"])
    def payments(self, request, pk=None):
        invoice = self.get_object()
        s = PaymentInputSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        payment = services.record_payment(by_user=request.user, invoice_id=invoice.pk, amount=d["amount"],
                                          method=d["method"], signoff_staff_id=d["signoff_staff_id"], note=d["note"])
        return Response(PaymentSerializer(payment).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        s = CancelSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        invoice = services.cancel_invoice(by_user=request.user, invoice_id=self.get_object().pk,
                                          reason=s.validated_data["reason"])
        return self._out(invoice)

    @action(detail=True, methods=["post"], url_path="send-email")
    def send_email(self, request, pk=None):
        invoice = self.get_object()
        services.require_work(request.user, invoice)
        if not services.send_invoice_email(invoice):
            raise ValidationError(["The email could not be sent. Check that the invoice is issued and the customer has an email address."])
        return self._out(invoice)


class PosSalesView(ServiceErrorMixin, APIView):
    """GET: POS sales (today by default; ?date=YYYY-MM-DD or ?date=all). POST: ring up a sale."""

    permission_classes = [CanViewInvoices]

    def _serialize(self, request, qs, many=False):
        from .serializers import InvoiceSerializer as S
        return S(qs, many=many, context={"request": request}).data

    def get(self, request):
        raw = request.query_params.get("date", "")
        if raw == "all":
            day = None
        elif raw:
            try:
                day = timezone.datetime.strptime(raw, "%Y-%m-%d").date()
            except ValueError:
                raise ValidationError({"date": "Use YYYY-MM-DD or 'all'."})
        else:
            day = timezone.localdate()
        return Response(self._serialize(request, services.pos_sales_for(request.user, day=day), many=True))

    def post(self, request):
        s = PosSaleSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        invoice = services.create_pos_sale(by_user=request.user, items=d["items"], discount=d["discount"],
                                           customer=d["customer"], tendered=d["amount_tendered"],
                                           signoff_staff_id=d["signoff_staff_id"], send_email=d["send_email"])
        fresh = services.visible_invoices(request.user).get(pk=invoice.pk)
        return Response(self._serialize(request, fresh), status=status.HTTP_201_CREATED)


class InvoicingDashboardView(APIView):
    permission_classes = [CanViewInvoices]

    def get(self, request):
        qs = services.visible_invoices(request.user)
        open_ = services.filter_by_status(qs, "open")
        overdue = services.filter_by_status(qs, "overdue")
        outstanding = open_.aggregate(t=Sum(F("total") - F("paid_amount")))["t"] or 0
        return Response({"drafts": services.filter_by_status(qs, "draft").count(), "open": open_.count(),
                         "overdue": overdue.count(), "outstanding": str(outstanding)})
