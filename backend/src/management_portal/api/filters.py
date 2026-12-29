from calendar import monthrange
from datetime import timedelta

from django.utils import timezone
from rest_framework import serializers


class DateRangeSerializer(serializers.Serializer):
    period = serializers.ChoiceField(
        choices=("all", "today", "last_7_days", "last_30_days", "this_month", "this_year", "custom"),
        default="all",
    )
    date_from = serializers.DateField(required=False)
    date_to = serializers.DateField(required=False)

    def validate(self, attrs):
        if attrs["period"] == "custom":
            start, end = attrs.get("date_from"), attrs.get("date_to")
            if not start or not end:
                raise serializers.ValidationError("Select both custom dates.")
            if start > end:
                raise serializers.ValidationError("The start date must be on or before the end date.")
        return attrs


def date_range(params=None, *, include_future=False):
    serializer = DateRangeSerializer(data=params if params is not None else {})
    serializer.is_valid(raise_exception=True)
    filters = serializer.validated_data
    today = timezone.localdate()
    period = filters["period"]
    if period == "custom":
        return filters["date_from"], filters["date_to"]
    if period == "all":
        return None, None
    starts = {
        "today": today,
        "last_7_days": today - timedelta(days=6),
        "last_30_days": today - timedelta(days=29),
        "this_month": today.replace(day=1),
        "this_year": today.replace(month=1, day=1),
    }
    end = today
    if include_future and period == "this_month":
        end = today.replace(day=monthrange(today.year, today.month)[1])
    elif include_future and period == "this_year":
        end = today.replace(month=12, day=31)
    return starts[period], end


def filter_by_date(queryset, dates, field="created_at", *, is_date=False):
    start, end = dates
    if start is None:
        return queryset
    lookup = field if is_date else f"{field}__date"
    return queryset.filter(**{f"{lookup}__gte": start, f"{lookup}__lte": end})


def filter_group(name, label, choices):
    return {"name": name, "label": label,
            "choices": [{"value": value, "label": title} for value, title in choices]}
