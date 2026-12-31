from rest_framework import serializers

from apps.invoicing.models import Customer

from . import services
from .models import Lead


class CustomerSerializer(serializers.ModelSerializer):
    location = serializers.CharField(source="address", read_only=True)
    orders_count = serializers.IntegerField(read_only=True)
    total_spent = serializers.DecimalField(max_digits=14, decimal_places=2, read_only=True)
    last_interaction = serializers.SerializerMethodField()
    unsubscribed = serializers.SerializerMethodField()
    sms_opted_out = serializers.SerializerMethodField()

    class Meta:
        model = Customer
        fields = ["id", "name", "customer_type", "contact_person", "email", "phone", "location", "notes", "is_active",
                  "orders_count", "total_spent", "last_interaction", "unsubscribed", "sms_opted_out"]

    def get_last_interaction(self, obj):
        last = getattr(obj, "last_invoice_date", None)
        return (last or obj.created_at.date()).isoformat()

    def get_sms_opted_out(self, obj):
        from apps.notifications.sms import normalize_phone

        number = normalize_phone(obj.phone)
        return bool(number) and number in self.context.get("sms_opted_out", set())

    def get_unsubscribed(self, obj):
        return bool(obj.email) and obj.email.lower() in self.context.get("opted_out", set())


class CustomerWriteSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=160)
    customer_type = serializers.ChoiceField(choices=Customer.Type.choices, required=False)
    contact_person = serializers.CharField(max_length=160, required=False, allow_blank=True)
    email = serializers.EmailField(required=False, allow_blank=True)
    phone = serializers.CharField(max_length=30, required=False, allow_blank=True)
    location = serializers.CharField(max_length=255, required=False, allow_blank=True)
    notes = serializers.CharField(max_length=500, required=False, allow_blank=True)

    def to_internal_value(self, data):
        out = super().to_internal_value(data)
        if "location" in out:
            out["address"] = out.pop("location")
        return out


class LeadSerializer(serializers.ModelSerializer):
    owner_name = serializers.SerializerMethodField()
    customer_name = serializers.CharField(source="customer.name", read_only=True, default=None)
    updated_on = serializers.SerializerMethodField()
    can_edit = serializers.SerializerMethodField()
    can_convert = serializers.SerializerMethodField()

    class Meta:
        model = Lead
        fields = ["id", "title", "prospect_name", "contact_phone", "contact_email", "estimated_value", "stage", "owner",
                  "owner_name", "customer", "customer_name", "updated_on", "can_edit", "can_convert"]

    def _user(self):
        return self.context["request"].user

    def get_owner_name(self, obj):
        return obj.owner.get_full_name() or obj.owner.email

    def get_updated_on(self, obj):
        return obj.updated_at.date().isoformat()

    def get_can_edit(self, obj):
        user = self._user()
        return services.can_manage_crm(user) and (user.role != "SALES" or obj.owner_id == user.id)

    def get_can_convert(self, obj):
        return self.get_can_edit(obj) and obj.stage == Lead.Stage.WON and obj.customer_id is None


class LeadWriteSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=200)
    prospect_name = serializers.CharField(max_length=160)
    contact_phone = serializers.CharField(max_length=30, required=False, allow_blank=True)
    contact_email = serializers.EmailField(required=False, allow_blank=True)
    estimated_value = serializers.DecimalField(max_digits=14, decimal_places=2, min_value=0, required=False)
    stage = serializers.ChoiceField(choices=Lead.Stage.choices, required=False)
    customer = serializers.PrimaryKeyRelatedField(queryset=Customer.objects.filter(is_walk_in=False), required=False,
                                                  allow_null=True)


class ConvertSerializer(serializers.Serializer):
    customer_type = serializers.ChoiceField(choices=Customer.Type.choices, required=False, default=Customer.Type.BUSINESS)
