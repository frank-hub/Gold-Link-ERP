from django.contrib import admin

from .models import Lead


@admin.register(Lead)
class LeadAdmin(admin.ModelAdmin):
    list_display = ["title", "prospect_name", "stage", "estimated_value", "owner", "updated_at"]
    list_filter = ["stage"]
    search_fields = ["title", "prospect_name"]
