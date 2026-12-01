"""Measure Survey AI stages and aggregate daily provider usage."""

from contextlib import contextmanager
from datetime import timedelta
from time import monotonic

from django.db import models
from django.utils import timezone

from .models import AIUsageMetric, Provider

PERIODS = (7, 30, 90)
COUNTERS = ("requests", "failures", "input_tokens", "output_tokens", "unreported_tokens")


@contextmanager
def stage(metrics: dict, name: str):
    started = monotonic()
    try:
        yield
    except Exception:
        metrics.setdefault("failed_stage", name)
        raise
    finally:
        metrics.setdefault("stages", []).append({"name": name, "ms": elapsed_ms(started)})


def elapsed_ms(started: float) -> int:
    return round((monotonic() - started) * 1000)


def record_request(metrics: dict) -> None:
    provider = metrics.get("provider", "unconfigured")
    if provider == "local":
        return
    bucket, _ = AIUsageMetric.objects.get_or_create(
        day=timezone.localdate(),
        provider=provider,
        model_name=metrics.get("model_name", ""),
    )
    amounts = {
        "requests": 1,
        "failures": int(metrics.get("failed", False)),
        "input_tokens": metrics.get("input_tokens", 0),
        "output_tokens": metrics.get("output_tokens", 0),
        "unreported_tokens": int(metrics.get("unreported_tokens", False)),
    }
    AIUsageMetric.objects.filter(pk=bucket.pk).update(**{
        name: models.F(name) + amount for name, amount in amounts.items()
    })


def usage_summary(days: int):
    today = timezone.localdate()
    grouped = (
        AIUsageMetric.objects.filter(day__range=(today - timedelta(days=days - 1), today))
        .exclude(provider="local")
        .values("provider", "model_name")
        .annotate(**{name: models.Sum(name) for name in COUNTERS})
        .order_by("-requests", "provider", "model_name")
    )
    labels = {**dict(Provider.choices), "unconfigured": "Provider unavailable"}
    rows = list(grouped)
    for row in rows:
        row["provider_label"] = labels.get(row["provider"], row["provider"])
        row["reported_tokens"] = (row.get("input_tokens") or 0) + (row.get("output_tokens") or 0)
    totals = {name: sum(row[name] for row in rows) for name in COUNTERS}
    totals["model_replies"] = sum(
        row["requests"] - row["failures"] for row in rows if row["provider"] != "unconfigured"
    )
    totals["reported_tokens"] = totals["input_tokens"] + totals["output_tokens"]
    return rows, totals
