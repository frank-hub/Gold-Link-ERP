from django.core.management.base import BaseCommand

from apps.inventory.models import Category, Product
from apps.inventory.services import apply_movement
from apps.inventory.models import StockMovement

CATEGORIES = ["Routers & Gateways", "ONT / ONU Devices", "Optical Transceivers",
              "Fiber Cabling & Patch", "Splicing & Test Tools", "Switches & OLT"]

# sku, name, category, price, stock, min, unit, vat_exempt
PRODUCTS = [
    ("GLN-RTR-100", "MikroTik hAP ac2 Router", "Routers & Gateways", 8500, 25, 5, "units", False),
    ("GLN-ONT-200", "Huawei HG8145V5 ONT", "ONT / ONU Devices", 4800, 40, 10, "units", False),
    ("GLN-SFP-300", "10G SFP+ LR Transceiver", "Optical Transceivers", 6200, 12, 5, "units", False),
    ("GLN-FBR-400", "Fiber Patch Cord SC/APC 3m", "Fiber Cabling & Patch", 350, 150, 30, "pcs", False),
    ("GLN-SPL-500", "Fusion Splicer Kit", "Splicing & Test Tools", 185000, 2, 1, "units", False),
    ("GLN-SW-600", "24-Port Gigabit Switch", "Switches & OLT", 32000, 6, 3, "units", False),
]


class Command(BaseCommand):
    help = "Creates the starter categories and sample products. Safe to run more than once."

    def handle(self, *args, **options):
        for name in CATEGORIES:
            Category.objects.get_or_create(name=name)
        made = 0
        for sku, name, cat, price, stock, mn, unit, exempt in PRODUCTS:
            product, created = Product.objects.get_or_create(
                sku=sku, defaults=dict(name=name, category=Category.objects.get(name=cat), unit_price=price,
                                       min_stock=mn, unit=unit, vat_exempt=exempt))
            if created and stock:
                apply_movement(product_id=product.pk, type=StockMovement.Type.STOCK_IN,
                               quantity_change=stock, reference="Opening stock", user=None)
                made += 1
        self.stdout.write(self.style.SUCCESS(f"{len(CATEGORIES)} categories ensured, {made} sample products created."))
