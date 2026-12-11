from secrets import token_hex
from uuid import uuid4

from django.db import models


def generate_portal_reference():
    # Historical migrations use this callable to recreate their original model state.
    return f"MP-{token_hex(10).upper()}"


class PortalIdentifiedModel(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid4, editable=False)
    legacy_id = models.PositiveBigIntegerField(null=True, unique=True, editable=False)

    class Meta:
        abstract = True
