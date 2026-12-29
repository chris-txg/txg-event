from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from accounts.inquiry_realtime import notify_inquiry_changed
from accounts.models import InquiryStatus, QuotationStatus, VendorInquiry, VendorInquiryReply
from projects.models import EventVendor


PENDING_ASSIGNMENT_STATUSES = (
    EventVendor.BookingStatus.SHORTLISTED,
    EventVendor.BookingStatus.INQUIRY_SENT,
    EventVendor.BookingStatus.QUOTED,
)


def _parse_estimated_guests(raw_attendance: str) -> int | None:
    cleaned = (raw_attendance or "").strip().replace(",", "")
    if cleaned.isdigit():
        val = int(cleaned)
        return val if val > 0 else None
    return None


def _build_accepted_project_message(assignment: EventVendor) -> str:
    project = assignment.project
    location = ", ".join(
        part
        for part in [
            project.event_locality,
            project.event_city,
            project.event_state,
            project.event_country,
        ]
        if part
    )
    lines = [
        f"Event: {project.project_name}",
        f"Service: {assignment.service_type}",
    ]
    if project.event_category:
        lines.append(f"Category: {project.event_category}")
    if location:
        lines.append(f"Location: {location}")
    if project.proposed_date:
        lines.append(f"Date: {project.proposed_date.strftime('%d %b %Y')}")
    if project.expected_attendance:
        lines.append(f"Guests: {project.expected_attendance}")
    if project.estimated_budget_range:
        budget_str = f"{project.currency} {project.estimated_budget_range}".strip()
        lines.append(f"Budget: {budget_str}")
    if assignment.agreed_budget is not None:
        lines.append(f"Agreed Budget: {project.currency} {assignment.agreed_budget}".strip())
    elif assignment.proposed_quote is not None:
        lines.append(f"Proposed Quote: {project.currency} {assignment.proposed_quote}".strip())

    details_block = "\n".join(lines)
    extra_blocks = []
    if project.project_description:
        extra_blocks.append(f"Overview:\n{project.project_description.strip()}")
    if assignment.notes:
        extra_blocks.append(f"Notes:\n{assignment.notes.strip()}")
    if assignment.marketplace_message:
        extra_blocks.append(f"Message:\n{assignment.marketplace_message.strip()}")

    if extra_blocks:
        return details_block + "\n\n" + "\n\n".join(extra_blocks)
    return details_block


def ensure_inquiry_chat_for_confirmed_assignment(assignment: EventVendor, actor) -> VendorInquiry | None:
    """
    Create (or append to) the shared inquiry chat thread between the event host
    and the vendor once a project request is accepted, populated with the
    project request details.
    """
    vendor_profile = assignment.partner_profile
    if vendor_profile is None:
        return None

    project = assignment.project
    owner = project.owner
    details_message = _build_accepted_project_message(assignment)

    existing = (
        VendorInquiry.objects.select_for_update()
        .filter(vendor=vendor_profile, sender=owner, project=project)
        .order_by("-updated_at")
        .first()
    )
    if existing is None:
        estimated_budget = (
            f"{project.currency} {project.estimated_budget_range}".strip()[:100]
            if project.estimated_budget_range
            else ""
        )
        inquiry = VendorInquiry.objects.create(
            vendor=vendor_profile,
            sender=owner,
            project=project,
            sender_name=(owner.get_full_name().strip() or owner.username)[:150],
            sender_email=owner.email,
            sender_phone=(owner.phone_number or "")[:30],
            event_date=project.proposed_date,
            estimated_guests=_parse_estimated_guests(project.expected_attendance),
            estimated_budget=estimated_budget,
            message=details_message,
            status=InquiryStatus.RESPONDED,
            unread_for_vendor=True,
            unread_for_sender=True,
        )
    else:
        is_vendor_actor = actor is not None and actor.pk == assignment.partner_id
        actor_name = (
            vendor_profile.business_name
            if is_vendor_actor
            else (owner.get_full_name().strip() or owner.username)
        )
        VendorInquiryReply.objects.create(
            inquiry=existing,
            sender=actor,
            sender_name=actor_name[:150],
            is_vendor_reply=is_vendor_actor,
            body=details_message,
        )
        existing.status = InquiryStatus.RESPONDED
        existing.unread_for_vendor = not is_vendor_actor
        existing.unread_for_sender = is_vendor_actor
        existing.save(update_fields=["status", "unread_for_vendor", "unread_for_sender", "updated_at"])
        inquiry = existing

    # If the host confirmed via Marketplace "Accept & Book" with a locked agreed_budget,
    # record an ACCEPTED quotation card in chat so both Host and Partner have consistent
    # revise/cancel controls inside the chat thread too.
    if assignment.agreed_budget is not None and assignment.agreed_budget > 0:
        already_logged = VendorInquiryReply.objects.filter(
            inquiry=inquiry,
            quotation_status=QuotationStatus.ACCEPTED,
            quotation_amount=assignment.agreed_budget,
        ).exists()
        if not already_logged:
            now = timezone.now()
            from_marketplace = assignment.marketplace_submitted_at is not None
            quote_sender = assignment.partner if from_marketplace else owner
            quote_sender_name = (
                vendor_profile.business_name
                if from_marketplace
                else (owner.get_full_name().strip() or owner.username)
            )
            quote_body = (
                (assignment.marketplace_message or "").strip()
                or (assignment.notes or "").strip()
                or f"Proposed quotation: INR {assignment.agreed_budget}"
            )
            VendorInquiryReply.objects.create(
                inquiry=inquiry,
                sender=quote_sender,
                sender_name=quote_sender_name[:150],
                is_vendor_reply=from_marketplace,
                body=quote_body,
                quotation_amount=assignment.agreed_budget,
                quotation_status=QuotationStatus.ACCEPTED,
                quotation_responded_at=now,
            )

    notify_inquiry_changed(inquiry)
    return inquiry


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
