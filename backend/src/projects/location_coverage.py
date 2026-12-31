from django.conf import settings
from django.db.models import Q

from accounts.models import UserType, VendorProfile


def host_location_error(user):
    if not settings.REQUIRE_HOST_LOCATION_COVERAGE or user.user_type != UserType.CUSTOMER:
        return None

    profile = getattr(user, "customer_profile", None)
    city = (profile.city or "").strip() if profile else ""
    if city:
        partners = VendorProfile.objects.filter(
            user__is_active=True,
            user__user_type__in=(UserType.VENDOR, UserType.EVENT_MANAGER),
            city__iexact=city,
            country__iexact=profile.country.strip(),
        )
        if profile.state and profile.state.strip():
            partners = partners.filter(Q(state__iexact=profile.state.strip()) | Q(state="") | Q(state__isnull=True))
        if partners.exists():
            return None

    return "We are coming soon to your location."
