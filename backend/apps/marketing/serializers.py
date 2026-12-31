from rest_framework import serializers

from . import services
from .models import Campaign, Recipient


class CampaignSerializer(serializers.ModelSerializer):
    audience_count = serializers.SerializerMethodField()
    sent_count = serializers.SerializerMethodField()
    failed_count = serializers.SerializerMethodField()
    pending_count = serializers.SerializerMethodField()
    conversion_count = serializers.SerializerMethodField()
    launch_date = serializers.SerializerMethodField()
    created_by_name = serializers.SerializerMethodField()
    can_send = serializers.SerializerMethodField()

    class Meta:
        model = Campaign
        fields = ["id", "name", "channel", "segment", "subject", "message", "status", "audience_count", "sent_count",
                  "failed_count", "pending_count", "conversion_count", "launch_date", "created_by_name", "can_send"]

    def _counts(self, obj):
        cache = self.context.setdefault("_counts", {})
        if obj.pk not in cache:
            rows = obj.recipients.values_list("status", flat=True)
            tally = {s: 0 for s in Recipient.Status.values}
            for s in rows:
                tally[s] += 1
            cache[obj.pk] = tally
        return cache[obj.pk]

    def get_audience_count(self, obj):
        return sum(self._counts(obj).values())

    def get_sent_count(self, obj):
        return self._counts(obj)["SENT"]

    def get_failed_count(self, obj):
        return self._counts(obj)["FAILED"]

    def get_pending_count(self, obj):
        t = self._counts(obj)
        return t["PENDING"] + t["SENDING"]

    def get_conversion_count(self, obj):
        return services.conversions(obj)

    def get_launch_date(self, obj):
        return obj.created_at.date().isoformat()

    def get_created_by_name(self, obj):
        return obj.created_by.get_full_name() or obj.created_by.email

    def get_can_send(self, obj):
        return (services.can_manage_marketing(self.context["request"].user) and obj.status == Campaign.Status.ACTIVE
                and self.get_pending_count(obj) > 0)


class CampaignWriteSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=160)
    channel = serializers.ChoiceField(choices=Campaign.Channel.choices, default=Campaign.Channel.EMAIL)
    segment = serializers.ChoiceField(choices=Campaign.Segment.choices)
    subject = serializers.CharField(max_length=200, required=False, allow_blank=True, default="")
    message = serializers.CharField(max_length=5000)


class TestEmailSerializer(serializers.Serializer):
    subject = serializers.CharField(max_length=200)
    message = serializers.CharField(max_length=5000)


class TestSmsSerializer(serializers.Serializer):
    phone = serializers.CharField(max_length=30)
    message = serializers.CharField(max_length=5000)
