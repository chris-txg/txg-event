from uuid import UUID

from rest_framework import serializers


def portal_id_lookup(identifier):
    return {"legacy_id" if isinstance(identifier, int) else "pk": identifier}


class PortalIDField(serializers.UUIDField):
    def to_internal_value(self, data):
        if type(data) is int or (isinstance(data, str) and data.isascii() and data.isdecimal() and len(data) <= 19):
            legacy_id = int(data)
            if 1 <= legacy_id <= 2**63 - 1:
                return legacy_id
            self.fail("invalid", value=data)
        if not isinstance(data, (str, UUID)):
            self.fail("invalid", value=data)
        return super().to_internal_value(data)
