"""
Account rules: creating logins, changing them safely, and the set/reset-password email.

The same emailed link is used for two things:
  * invite  - a new employee/user with no password yet sets their first password
  * reset   - someone forgot their password
"""
import logging

from django.conf import settings
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils.encoding import force_bytes
from django.utils.http import urlsafe_base64_encode

from .models import User

logger = logging.getLogger(__name__)


# ----------------------------------------------------------------------- email
def build_password_link(user) -> str:
    uid = urlsafe_base64_encode(force_bytes(user.pk))
    token = default_token_generator.make_token(user)
    base = getattr(settings, "FRONTEND_URL", "http://localhost:5173").rstrip("/")
    return f"{base}/reset-password?uid={uid}&token={token}"


def send_password_email(user, *, invite: bool = False) -> bool:
    """Sends the set/reset-password link. Returns False (and logs to EmailLog) if it could not be sent."""
    from apps.notifications.mailer import send_email

    hours = getattr(settings, "PASSWORD_RESET_TIMEOUT", 3 * 24 * 3600) // 3600
    subject = "Your Gold Link ERP account" if invite else "Reset your Gold Link ERP password"
    ctx = {"name": user.first_name or "there", "invite": invite, "link": build_password_link(user), "hours": hours}
    return send_email(kind="invite" if invite else "password_reset", to=[user.email], subject=subject,
                      template="password", context=ctx)


def send_password_email_safely(user, *, invite: bool = False) -> bool:
    try:
        return send_password_email(user, invite=invite)
    except Exception:  # SMTP down, bad config...
        logger.exception("Could not send password email to user %s", user.pk)
        return False


def send_invite_email_safely(user) -> bool:
    return send_password_email_safely(user, invite=True)


# -------------------------------------------------------------------- accounts
@transaction.atomic
def create_user_account(*, email, first_name, last_name, role, password=None) -> User:
    user = User.objects.create_user(
        email=email, password=password or None, first_name=first_name, last_name=last_name, role=role
    )
    if not password:
        user.set_unusable_password()
        user.save(update_fields=["password"])
        transaction.on_commit(lambda: send_invite_email_safely(user))
    return user


@transaction.atomic
def update_user_account(*, by_user, user: User, **changes) -> User:
    """Admin edits to a login. Keeps the linked HR record (if any) in step with is_active."""
    user = User.objects.select_for_update().get(pk=user.pk)
    new_role = changes.get("role", user.role)
    new_active = changes.get("is_active", user.is_active)

    if user.pk == by_user.pk and (new_role != user.role or new_active is False):
        raise ValidationError("You cannot change your own role or deactivate your own account.")

    employee = getattr(user, "employee", None)  # accounts without an HR profile are fine
    if "is_active" in changes and employee is not None and new_active != user.is_active:
        Status = employee.Status
        if new_active and employee.status == Status.TERMINATED:
            raise ValidationError("This employee was terminated. Reinstate them from the HR module.")
        if new_active:
            employee.status = Status.ACTIVE
        elif employee.status == Status.ACTIVE:
            employee.status = Status.SUSPENDED
        employee.save(update_fields=["status", "updated_at"])

    for field, value in changes.items():
        setattr(user, field, value)
    user.save()
    return user
