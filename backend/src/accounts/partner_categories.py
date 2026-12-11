from rest_framework.exceptions import ValidationError

from management_portal.models import PartnerCategory

from .models import UserType


CATEGORY_AUDIENCES = {UserType.EVENT_MANAGER: "for_event_managers", UserType.VENDOR: "for_service_providers"}


def resolve_partner_categories(user_type, ids=None, legacy_code=None):
    audience = CATEGORY_AUDIENCES.get(user_type)
    if not audience:
        raise ValidationError({"category_ids": "Categories are only available to partner accounts."})

    categories = PartnerCategory.objects.filter(is_active=True, **{audience: True})
    if ids is None and legacy_code:
        category = categories.filter(legacy_vendor_code__iexact=legacy_code).first() or categories.filter(name__iexact=legacy_code).first()
        if category:
            return [category]
        raise ValidationError({"business_category": "Choose an active service category."})

    if not ids:
        raise ValidationError({"category_ids": "Choose at least one category."})

    by_id = categories.in_bulk([value for value in ids if not isinstance(value, int)])
    by_id.update(categories.in_bulk([value for value in ids if isinstance(value, int)], field_name="legacy_id"))
    if len(by_id) != len(set(ids)):
        raise ValidationError({"category_ids": "Choose active categories available to your account type."})
    return list({by_id[value].pk: by_id[value] for value in ids}.values())
