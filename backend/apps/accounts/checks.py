from django.conf import settings
from django.core import checks

BLACKLIST_APP = "rest_framework_simplejwt.token_blacklist"


@checks.register()
def token_blacklist_installed(app_configs, **kwargs):
    """Sign-out revokes the refresh token, which only works when SimpleJWT's blacklist app is installed."""
    if BLACKLIST_APP in settings.INSTALLED_APPS:
        return []
    return [
        checks.Error(
            "Signing out cannot revoke refresh tokens because the SimpleJWT blacklist app is not installed.",
            hint=f"Add '{BLACKLIST_APP}' to INSTALLED_APPS, then run 'python manage.py migrate'.",
            id="accounts.E001",
        )
    ]