from django.contrib import admin

from .models import Category, Product, StockMovement


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ["name", "is_active"]


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = ["sku", "name", "category", "unit_price", "stock", "min_stock", "is_active"]
    list_filter = ["category", "is_active", "vat_exempt"]
    search_fields = ["sku", "name"]
    readonly_fields = ["stock"]  # change stock through the API so a movement is always recorded


@admin.register(StockMovement)
class StockMovementAdmin(admin.ModelAdmin):
    list_display = ["created_at", "product", "type", "quantity_change", "balance_after", "reference", "performed_by"]
    list_filter = ["type"]

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
