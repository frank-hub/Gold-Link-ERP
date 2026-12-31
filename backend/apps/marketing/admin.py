from django.contrib import admin

from .models import Campaign, OptOut, Recipient


class RecipientInline(admin.TabularInline):
    model = Recipient
    extra = 0
    fields = ["email", "name", "status", "sent_at", "error"]
    readonly_fields = fields
    can_delete = False


@admin.register(Campaign)
class CampaignAdmin(admin.ModelAdmin):
    list_display = ["name", "segment", "status", "created_by", "created_at"]
    inlines = [RecipientInline]


@admin.register(OptOut)
class OptOutAdmin(admin.ModelAdmin):
    list_display = ["email", "created_at"]
    search_fields = ["email"]
