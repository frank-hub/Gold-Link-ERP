from decimal import Decimal

from rest_framework import serializers

from apps.inventory.models import Product

from . import services
from .models import Customer, Invoice, InvoiceItem, Payment


class CustomerSerializer(serializers.ModelSerializer):
    class Meta:
        model = Customer
        fields = ["id", "name", "email", "phone", "address", "is_active"]


class InvoiceItemSerializer(serializers.ModelSerializer):
    line_total = serializers.DecimalField(max_digits=14, decimal_places=2, read_only=True)

    class Meta:
        model = InvoiceItem
        fields = ["id", "product", "sku", "name", "quantity", "unit_price", "vat_exempt", "line_total"]


class PaymentSerializer(serializers.ModelSerializer):
    method_label = serializers.CharField(source="get_method_display", read_only=True)
    received_by_name = serializers.SerializerMethodField()

    class Meta:
        model = Payment
        fields = ["id", "amount", "tendered", "method", "method_label", "received_by_name", "signed_off_by", "note",
                  "received_at"]

    def get_received_by_name(self, obj):
        return (obj.received_by.get_full_name() or obj.received_by.email) if obj.received_by else "—"


class InvoiceSerializer(serializers.ModelSerializer):
    number = serializers.CharField(source="display_number", read_only=True)
    status = serializers.SerializerMethodField()
    stored_status = serializers.CharField(source="status", read_only=True)
    balance = serializers.DecimalField(max_digits=14, decimal_places=2, read_only=True)
    items = InvoiceItemSerializer(many=True, read_only=True)
    payments = PaymentSerializer(many=True, read_only=True)
    created_by_name = serializers.SerializerMethodField()
    emailed = serializers.SerializerMethodField()
    can_edit = serializers.SerializerMethodField()
    can_issue = serializers.SerializerMethodField()
    can_pay = serializers.SerializerMethodField()
    can_cancel = serializers.SerializerMethodField()

    class Meta:
        model = Invoice
        fields = ["id", "number", "source", "customer", "customer_name", "customer_email", "created_by_name", "status",
                  "stored_status", "issue_date", "due_date", "subtotal", "discount", "tax", "total", "paid_amount",
                  "balance", "emailed", "emailed_at", "cancelled_reason", "items", "payments",
                  "can_edit", "can_issue", "can_pay", "can_cancel", "created_at"]

    def get_status(self, obj):
        return services.display_status(obj)

    def get_created_by_name(self, obj):
        return (obj.created_by.get_full_name() or obj.created_by.email) if obj.created_by else "—"

    def get_emailed(self, obj):
        return obj.emailed_at is not None

    def _user(self):
        return self.context["request"].user

    def _mine(self, obj):
        u = self._user()
        return services.can_work_invoices(u) and (u.role != u.Role.SALES or obj.created_by_id == u.id)

    def get_can_edit(self, obj):
        return obj.status == Invoice.Status.DRAFT and self._mine(obj)

    get_can_issue = get_can_edit

    def get_can_pay(self, obj):
        return obj.status == Invoice.Status.SENT and obj.balance > 0 and self._mine(obj)

    def get_can_cancel(self, obj):
        voidable = obj.paid_amount == 0 or obj.source == Invoice.Source.POS
        return obj.status == Invoice.Status.SENT and voidable and services.is_admin(self._user())


class LineInputSerializer(serializers.Serializer):
    product = serializers.PrimaryKeyRelatedField(queryset=Product.objects.all())
    quantity = serializers.IntegerField(min_value=1)


class InvoiceWriteSerializer(serializers.Serializer):
    customer = serializers.PrimaryKeyRelatedField(queryset=Customer.objects.all())
    due_date = serializers.DateField()
    discount = serializers.DecimalField(max_digits=14, decimal_places=2, min_value=0, required=False, default=0)
    items = LineInputSerializer(many=True, allow_empty=False)
    issue = serializers.BooleanField(required=False, default=False)
    send_email = serializers.BooleanField(required=False, default=False)


class PaymentInputSerializer(serializers.Serializer):
    amount = serializers.DecimalField(max_digits=14, decimal_places=2, min_value=Decimal("0.01"))
    method = serializers.ChoiceField(choices=Payment.Method.choices, required=False, default=Payment.Method.CASH)
    signoff_staff_id = serializers.CharField(max_length=20, required=False, allow_blank=True, default="")
    note = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")


class CancelSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=255, allow_blank=True, required=False, default="")


class IssueSerializer(serializers.Serializer):
    send_email = serializers.BooleanField(required=False, default=False)


class PosSaleSerializer(serializers.Serializer):
    items = LineInputSerializer(many=True, allow_empty=False)
    discount = serializers.DecimalField(max_digits=14, decimal_places=2, min_value=0, required=False, default=0)
    customer = serializers.PrimaryKeyRelatedField(queryset=Customer.objects.filter(is_walk_in=False), required=False,
                                                  allow_null=True, default=None)
    amount_tendered = serializers.DecimalField(max_digits=14, decimal_places=2, min_value=0, required=False,
                                               allow_null=True, default=None)
    signoff_staff_id = serializers.CharField(max_length=20, required=False, allow_blank=True, default="")
    send_email = serializers.BooleanField(required=False, default=True)
