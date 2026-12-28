"""
Business rules for Inventory.

- INVENTORY officers and SUPER_ADMIN manage products, categories and stock.
- Everyone with a role that deals with stock can *see* it: Management, Finance, Sales (read-only).
- Stock only ever changes through apply_movement(), which writes the movement row and updates the
  cached Product.stock in one transaction under a row lock, so the log and the total cannot disagree
  and two people selling the last unit cannot both succeed.
"""
from django.contrib.auth import get_user_model
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction

from .models import Category, Product, StockMovement

User = get_user_model()
M = StockMovement.Type


def can_manage_inventory(user) -> bool:
    return user.is_authenticated and user.role in (User.Role.SUPER_ADMIN, User.Role.INVENTORY)


def can_view_inventory(user) -> bool:
    return user.is_authenticated and user.role in (
        User.Role.SUPER_ADMIN, User.Role.INVENTORY, User.Role.MANAGEMENT, User.Role.FINANCE, User.Role.SALES,
    )


def require_inventory(user):
    if not can_manage_inventory(user):
        raise PermissionDenied("Only the inventory officer or an administrator can do this.")


@transaction.atomic
def apply_movement(*, product_id, type, quantity_change, reference, user) -> StockMovement:
    """The one place stock changes. Raises ValidationError rather than letting stock go below zero."""
    if quantity_change == 0:
        raise ValidationError("Quantity cannot be zero.")
    product = Product.objects.select_for_update().get(pk=product_id)
    new_balance = product.stock + quantity_change
    if new_balance < 0:
        raise ValidationError(
            f"Not enough stock for {product.name}: {product.stock} {product.unit} available, "
            f"{abs(quantity_change)} requested."
        )
    previous = product.stock
    product.stock = new_balance
    product.save(update_fields=["stock"])
    movement = StockMovement.objects.create(
        product=product, type=type, quantity_change=quantity_change, balance_after=new_balance,
        reference=reference, performed_by=user,
    )
    # Alert once, on the movement that takes stock down to the reorder level (not on every sale after it).
    if previous > product.min_stock >= new_balance:
        from apps.notifications import notify
        pid = product.pk
        transaction.on_commit(lambda: notify.stock_alert(pid, previous, new_balance))
    return movement


@transaction.atomic
def create_product(*, by_user, opening_stock=0, **fields) -> Product:
    require_inventory(by_user)
    fields["sku"] = fields["sku"].strip().upper()
    product = Product(**fields)
    product.full_clean()
    product.save()
    if opening_stock:
        apply_movement(product_id=product.pk, type=M.STOCK_IN, quantity_change=opening_stock,
                       reference="Opening stock", user=by_user)
        product.refresh_from_db()
    return product


@transaction.atomic
def update_product(*, by_user, product: Product, **fields) -> Product:
    """Details and price only. Stock changes go through stock_in / adjust_stock."""
    require_inventory(by_user)
    if "sku" in fields:
        fields["sku"] = fields["sku"].strip().upper()
    for key, value in fields.items():
        setattr(product, key, value)
    product.full_clean()
    product.save()
    return product


def stock_in(*, by_user, product_id, quantity, reference) -> StockMovement:
    require_inventory(by_user)
    if quantity <= 0:
        raise ValidationError({"quantity": "Stock-in quantity must be more than zero."})
    return apply_movement(product_id=product_id, type=M.STOCK_IN, quantity_change=quantity,
                          reference=reference.strip() or "Stock received", user=by_user)


def adjust_stock(*, by_user, product_id, delta, reason) -> StockMovement:
    require_inventory(by_user)
    if not reason or not reason.strip():
        raise ValidationError({"reference": "Give a reason for the adjustment (e.g. audit count, damaged)."})
    return apply_movement(product_id=product_id, type=M.ADJUSTMENT, quantity_change=delta,
                          reference=reason.strip(), user=by_user)


def create_category(*, by_user, name) -> Category:
    require_inventory(by_user)
    name = " ".join(name.split())
    if Category.objects.filter(name__iexact=name).exists():
        raise ValidationError({"name": "This category already exists."})
    category = Category(name=name)
    category.full_clean()
    category.save()
    return category
