from rest_framework import serializers

from .models import Category, Product, StockMovement


class CategorySerializer(serializers.ModelSerializer):
    product_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Category
        fields = ["id", "name", "is_active", "product_count"]
        read_only_fields = ["is_active"]


class ProductSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source="category.name", read_only=True)
    stock_status = serializers.CharField(read_only=True)

    class Meta:
        model = Product
        fields = ["id", "sku", "name", "category", "category_name", "description", "unit", "unit_price",
                  "vat_exempt", "min_stock", "stock", "stock_status", "is_active"]
        read_only_fields = ["stock"]


class ProductCreateSerializer(serializers.ModelSerializer):
    opening_stock = serializers.IntegerField(min_value=0, required=False, default=0)

    class Meta:
        model = Product
        fields = ["sku", "name", "category", "description", "unit", "unit_price", "vat_exempt",
                  "min_stock", "opening_stock"]


class ProductUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = Product
        fields = ["sku", "name", "category", "description", "unit", "unit_price", "vat_exempt",
                  "min_stock", "is_active"]
        extra_kwargs = {f: {"required": False} for f in fields}


class StockInSerializer(serializers.Serializer):
    quantity = serializers.IntegerField(min_value=1)
    reference = serializers.CharField(max_length=120, allow_blank=True, required=False, default="")


class AdjustSerializer(serializers.Serializer):
    delta = serializers.IntegerField()
    reference = serializers.CharField(max_length=120, allow_blank=True, required=False, default="")


class StockMovementSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source="product.name", read_only=True)
    sku = serializers.CharField(source="product.sku", read_only=True)
    type_label = serializers.CharField(source="get_type_display", read_only=True)
    performed_by_name = serializers.SerializerMethodField()

    class Meta:
        model = StockMovement
        fields = ["id", "product", "product_name", "sku", "type", "type_label", "quantity_change",
                  "balance_after", "reference", "performed_by_name", "created_at"]

    def get_performed_by_name(self, obj):
        return (obj.performed_by.get_full_name() or obj.performed_by.email) if obj.performed_by else "System"
