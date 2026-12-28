from django.core.exceptions import PermissionDenied as DjangoPermissionDenied
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import Count, F, Q
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from . import services
from .models import Category, Product, StockMovement
from .permissions import CanViewInventory, InventoryManageOrReadOnly
from .serializers import (AdjustSerializer, CategorySerializer, ProductCreateSerializer, ProductSerializer,
                          ProductUpdateSerializer, StockInSerializer, StockMovementSerializer)


class ServiceErrorMixin:
    """services.py raises plain Django exceptions; turn them into proper 400/403 responses."""

    def handle_exception(self, exc):
        if isinstance(exc, DjangoValidationError):
            detail = exc.message_dict if hasattr(exc, "error_dict") else exc.messages
            exc = ValidationError(detail)
        elif isinstance(exc, DjangoPermissionDenied):
            exc = PermissionDenied(str(exc) or None)
        return super().handle_exception(exc)


class CategoryViewSet(ServiceErrorMixin, mixins.ListModelMixin, mixins.CreateModelMixin, viewsets.GenericViewSet):
    serializer_class = CategorySerializer
    permission_classes = [InventoryManageOrReadOnly]

    def get_queryset(self):
        return Category.objects.annotate(product_count=Count("products"))

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        category = services.create_category(by_user=request.user, name=serializer.validated_data["name"])
        category.product_count = 0
        return Response(self.get_serializer(category).data, status=status.HTTP_201_CREATED)


class ProductViewSet(ServiceErrorMixin, viewsets.GenericViewSet, mixins.ListModelMixin, mixins.RetrieveModelMixin):
    permission_classes = [InventoryManageOrReadOnly]
    serializer_class = ProductSerializer

    def get_queryset(self):
        qs = Product.objects.select_related("category")
        p = self.request.query_params
        if p.get("category"):
            qs = qs.filter(category_id=p["category"])
        if p.get("low") in ("1", "true"):
            qs = qs.filter(stock__lte=F("min_stock"))
        if p.get("active") in ("1", "true"):
            qs = qs.filter(is_active=True)
        if p.get("search"):
            qs = qs.filter(Q(name__icontains=p["search"]) | Q(sku__icontains=p["search"]))
        return qs

    def create(self, request, *args, **kwargs):
        serializer = ProductCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        product = services.create_product(by_user=request.user, **serializer.validated_data)
        return Response(ProductSerializer(product).data, status=status.HTTP_201_CREATED)

    def partial_update(self, request, *args, **kwargs):
        product = self.get_object()
        serializer = ProductUpdateSerializer(product, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        product = services.update_product(by_user=request.user, product=product, **serializer.validated_data)
        return Response(ProductSerializer(product).data)

    update = partial_update  # PUT behaves like PATCH: there is nothing to blank out

    @action(detail=True, methods=["post"], url_path="stock-in")
    def stock_in(self, request, pk=None):
        product = self.get_object()
        s = StockInSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        mv = services.stock_in(by_user=request.user, product_id=product.pk, **s.validated_data)
        return Response(StockMovementSerializer(mv).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def adjust(self, request, pk=None):
        product = self.get_object()
        s = AdjustSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        mv = services.adjust_stock(by_user=request.user, product_id=product.pk,
                                   delta=s.validated_data["delta"], reason=s.validated_data["reference"])
        return Response(StockMovementSerializer(mv).data, status=status.HTTP_201_CREATED)


class StockMovementViewSet(ServiceErrorMixin, viewsets.ReadOnlyModelViewSet):
    permission_classes = [CanViewInventory]
    serializer_class = StockMovementSerializer

    def get_queryset(self):
        qs = StockMovement.objects.select_related("product", "performed_by")
        product = self.request.query_params.get("product")
        return qs.filter(product_id=product) if product else qs


class InventoryDashboardView(APIView):
    permission_classes = [CanViewInventory]

    def get(self, request):
        products = Product.objects.filter(is_active=True)
        return Response({
            "products": products.count(),
            "low_stock": products.filter(stock__gt=0, stock__lte=F("min_stock")).count(),
            "out_of_stock": products.filter(stock__lte=0).count(),
        })
