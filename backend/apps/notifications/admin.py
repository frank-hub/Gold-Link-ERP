from django.contrib import admin

from .models import EmailLog


@admin.register(EmailLog)
class EmailLogAdmin(admin.ModelAdmin):
    list_display = ["created_at", "kind", "to", "subject", "status"]
    list_filter = ["status", "kind"]
    search_fields = ["to", "subject"]
    readonly_fields = [f.name for f in EmailLog._meta.fields]

    def has_add_permission(self, request):
        return False


from .models import SmsLog  # noqa: E402


@admin.register(SmsLog)
class SmsLogAdmin(admin.ModelAdmin):
    list_display = ["created_at", "kind", "to", "status", "error"]
    list_filter = ["status", "kind"]
    search_fields = ["to", "text"]
    readonly_fields = [f.name for f in SmsLog._meta.fields]

    def has_add_permission(self, request):
        return False
