from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.views import TokenObtainPairView

from . import services
from .models import User
from .permissions import IsSuperAdmin
from .serializers import (
    ChangePasswordSerializer, LoginSerializer, LogoutSerializer, MeUpdateSerializer,
    PasswordResetConfirmSerializer, PasswordResetRequestSerializer, UserCreateSerializer,
    UserSerializer, UserUpdateSerializer,
)


class LoginRateThrottle(AnonRateThrottle):
    scope = "login"
    rate = "10/min"


class PasswordResetRateThrottle(AnonRateThrottle):
    scope = "password_reset"
    rate = "5/hour"


class ServiceErrorMixin:
    """services.py raises plain Django ValidationError; turn it into a 400."""

    def handle_exception(self, exc):
        if isinstance(exc, DjangoValidationError):
            detail = exc.message_dict if hasattr(exc, "error_dict") else exc.messages
            exc = ValidationError(detail)
        return super().handle_exception(exc)


# ------------------------------------------------------------------------ auth
class LoginView(TokenObtainPairView):
    """POST email + password -> {access, refresh, user}"""

    serializer_class = LoginSerializer
    throttle_classes = [LoginRateThrottle]


class LogoutView(APIView):
    """POST the refresh token to end the session on this device."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = LogoutSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(status=status.HTTP_204_NO_CONTENT)


class MeView(APIView):
    """The signed-in user's own account. They can edit their name, nothing else."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(UserSerializer(request.user).data)

    def patch(self, request):
        serializer = MeUpdateSerializer(request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(UserSerializer(request.user).data)


class ChangePasswordView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = ChangePasswordSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response({"detail": "Password changed."})


# These two are public. authentication_classes = [] so a stale/expired token the browser
# still sends cannot turn a harmless request into a 401.
class PasswordResetRequestView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [PasswordResetRateThrottle]

    def post(self, request):
        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = User.objects.filter(email__iexact=serializer.validated_data["email"], is_active=True).first()
        if user:
            services.send_password_email_safely(user)
        # Same answer whether or not the email exists, so this cannot be used to find accounts
        return Response({"detail": "If that email belongs to an account, a reset link has been sent."})


class PasswordResetConfirmView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [PasswordResetRateThrottle]

    def post(self, request):
        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response({"detail": "Password updated. You can now sign in."})


# ------------------------------------------------------------ user management
class UserViewSet(
    ServiceErrorMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet,
):
    """Administrators manage logins. No delete: deactivate instead so records keep their history."""

    permission_classes = [IsSuperAdmin]
    http_method_names = ["get", "post", "patch", "head", "options"]

    def get_serializer_class(self):
        if self.action == "create":
            return UserCreateSerializer
        if self.action == "partial_update":
            return UserUpdateSerializer
        return UserSerializer

    def get_queryset(self):
        qs = User.objects.select_related("employee__department", "employee__job_role").order_by("email")
        p = self.request.query_params
        if p.get("role"):
            qs = qs.filter(role=p["role"].upper())
        if p.get("is_active") in ("true", "false"):
            qs = qs.filter(is_active=p["is_active"] == "true")
        if p.get("q"):
            from django.db.models import Q
            q = p["q"]
            qs = qs.filter(Q(email__icontains=q) | Q(first_name__icontains=q) | Q(last_name__icontains=q))
        return qs

    def create(self, request, *args, **kwargs):
        serializer = UserCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(UserSerializer(user).data, status=status.HTTP_201_CREATED)

    def partial_update(self, request, *args, **kwargs):
        serializer = UserUpdateSerializer(self.get_object(), data=request.data, partial=True, context={"request": request})
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(UserSerializer(self.get_queryset().get(pk=user.pk)).data)

    @action(detail=True, methods=["post"], url_path="send-invite")
    def send_invite(self, request, pk=None):
        """Email the user a link to set or reset their password."""
        user = self.get_object()
        if not user.is_active:
            raise ValidationError(["This account is deactivated."])
        if not services.send_password_email_safely(user, invite=not user.has_usable_password()):
            return Response({"detail": "The email could not be sent. Check the email settings."},
                            status=status.HTTP_503_SERVICE_UNAVAILABLE)
        return Response({"detail": f"Email sent to {user.email}."})
