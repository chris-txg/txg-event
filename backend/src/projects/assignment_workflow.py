from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from projects.models import EventVendor


PENDING_ASSIGNMENT_STATUSES = (
    EventVendor.BookingStatus.SHORTLISTED,
    EventVendor.BookingStatus.INQUIRY_SENT,
    EventVendor.BookingStatus.QUOTED,
)


def change_assignment_status(assignment, new_status, actor):
    if assignment.status == new_status:
        return

    if new_status == EventVendor.BookingStatus.CONFIRMED:
        if actor.pk != assignment.recipient_id:
            raise PermissionDenied("Only the recipient of an enquiry can confirm it.")
        if assignment.status not in PENDING_ASSIGNMENT_STATUSES:
            raise ValidationError({"status": "Only pending enquiries can be confirmed."})
        assignment.confirmed_by = actor
        assignment.confirmed_at = timezone.now()
    elif new_status == EventVendor.BookingStatus.COMPLETED:
        if assignment.status != EventVendor.BookingStatus.CONFIRMED:
            raise ValidationError({"status": "Confirm the enquiry before completing it."})
    elif new_status in PENDING_ASSIGNMENT_STATUSES:
        assignment.confirmed_by = None
        assignment.confirmed_at = None

    assignment.status = new_status
