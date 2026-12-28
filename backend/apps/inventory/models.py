from decimal import Decimal

from django.conf import settings
from django.db import models


class Category(models.Model):
    name = models.CharField(max_length=80, unique=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]
        verbose_name_plural = "categories"

    def __str__(self):
        return self.name


class Product(models.Model):
    sku = models.CharField(max_length=40, unique=True)
    name = models.CharField(max_length=160)
    category = models.ForeignKey(Category, on_delete=models.PROTECT, related_name="products")
    description = models.CharField(max_length=255, blank=True)
    unit = models.CharField(max_length=20, default="units")
    unit_price = models.DecimalField(max_digits=12, decimal_places=2)
    vat_exempt = models.BooleanField(default=False, help_text="Zero-rated: no VAT is charged on this product.")
    min_stock = models.PositiveIntegerField(default=5, help_text="Reorder level.")
    # Cached running total. Only inventory.services may change it, always together with a StockMovement.
    stock = models.IntegerField(default=0, editable=False)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name"]
        constraints = [
            models.CheckConstraint(condition=models.Q(stock__gte=0), name="product_stock_not_negative"),
            models.CheckConstraint(condition=models.Q(unit_price__gt=Decimal("0")), name="product_price_positive"),
        ]

    def __str__(self):
        return f"{self.sku} {self.name}"

    @property
    def stock_status(self) -> str:
        if self.stock <= 0:
            return "Out of Stock"
        if self.stock <= self.min_stock:
            return "Low Stock"
        return "In Stock"


class StockMovement(models.Model):
    class Type(models.TextChoices):
        STOCK_IN = "STOCK_IN", "Stock-In"
        ADJUSTMENT = "ADJUSTMENT", "Adjustment"
        SALE = "SALE", "Sale"
        RETURN = "RETURN", "Return"

    product = models.ForeignKey(Product, on_delete=models.PROTECT, related_name="movements")
    type = models.CharField(max_length=12, choices=Type.choices)
    quantity_change = models.IntegerField()
    balance_after = models.IntegerField()
    reference = models.CharField(max_length=120, blank=True)
    performed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="stock_movements"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [models.CheckConstraint(condition=~models.Q(quantity_change=0), name="movement_nonzero")]

    def __str__(self):
        return f"{self.product.sku} {self.quantity_change:+d} ({self.type})"
