from django.conf import settings
from django.db import OperationalError, connection
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.fields import DateTimeField
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import AuditAction, AuditLog
from management_portal.api.identifiers import portal_id_lookup
from management_portal.api.pricing import dashboard_pricing_data, signup_options_data
from management_portal.api.serializers import (
    CreateHostEventCreditOrderSerializer,
    PartnerSubscriptionSerializer,
    SelectPlanSerializer,
    VerifyPartnerPaymentSerializer,
)
from management_portal.host_credits import (
    create_host_event_credit_order,
    verify_host_event_credit_order,
)
from management_portal.models import PartnerSubscription
from management_portal.subscriptions import (
    AUDIENCES,
    GATEWAY_CHECKOUT,
    BillingUnavailable,
    activate_scheduled_renewal,
    choose_plan,
    reconcile_discarded_checkout,
    refund_recorded,
    refresh_subscription,
    sync_razorpay_webhook,
    verify_order_payment,
    verify_payment_signature,
)


class HostAndPartnerPricingView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(dashboard_pricing_data(request.user), headers={"Cache-Control": "private, no-store"})


class SignupOptionsView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        return Response(signup_options_data(), headers={"Cache-Control": "no-store"})


class PartnerSubscriptionView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = SelectPlanSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        subscription = choose_plan(request.user, **serializer.validated_data)
        return Response(PartnerSubscriptionSerializer(subscription).data, headers={"Cache-Control": "private, no-store"})


class PartnerRenewalActivationView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        try:
            subscription = activate_scheduled_renewal(request.user, pk)
        except OperationalError as exc:
            if connection.vendor != "sqlite" or "locked" not in str(exc).lower():
                raise
            return Response({"detail": "Renewal activation is temporarily unavailable. Please try again."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        return Response({
            **PartnerSubscriptionSerializer(subscription).data,
            "pricing": dashboard_pricing_data(request.user),
        }, headers={"Cache-Control": "private, no-store"})


class PartnerSubscriptionActionView(APIView):
    permission_classes = [IsAuthenticated]
    cancel = False
    verify = False

    def post(self, request, pk):
        if request.user.user_type not in AUDIENCES:
            raise PermissionDenied()
        payment = None
        if self.verify:
            serializer = VerifyPartnerPaymentSerializer(data=request.data)
            serializer.is_valid(raise_exception=True)
            payment = serializer.validated_data
        subscription = PartnerSubscription.objects.filter(
            GATEWAY_CHECKOUT, user=request.user, **portal_id_lookup(pk),
        ).first()
        if subscription:
            try:
                if payment is None:
                    subscription = refresh_subscription(subscription, cancel=self.cancel)
                else:
                    subscription = verify_order_payment(subscription, **payment)
            except PartnerSubscription.DoesNotExist:
                pass  # A concurrent cancellation may have moved the order reference to the audit log.
            except OperationalError as exc:
                if connection.vendor != "sqlite" or "locked" not in str(exc).lower() or self.cancel:
                    raise
                return Response({
                    "detail": "Payment confirmation is temporarily unavailable. Please check again shortly.",
                }, status=status.HTTP_503_SERVICE_UNAVAILABLE, headers={"Cache-Control": "private, no-store"})
            else:
                data = PartnerSubscriptionSerializer(subscription).data
                if subscription.status in (PartnerSubscription.Status.ACTIVE, PartnerSubscription.Status.SCHEDULED):
                    data["pricing"] = dashboard_pricing_data(request.user)
                return Response(data, headers={"Cache-Control": "private, no-store"})

        if isinstance(pk, int):
            raise NotFound()
        discarded = get_object_or_404(AuditLog, pk=pk, actor=request.user, action=AuditAction.PARTNER_CHECKOUT_DISCARDED)
        if payment is not None:
            verify_payment_signature(discarded.correlation_id, discarded.details["key_id"], **payment)
        refunded = refund_recorded(discarded) if self.cancel else reconcile_discarded_checkout(discarded)
        return Response({
            "id": str(discarded.pk),
            "plan_name": discarded.details["plan_name"],
            "status": PartnerSubscription.Status.ENDED,
            "is_test": False,
            "is_one_time": True,
            "cancel_at_period_end": False,
            "checkout_cancelled_at": DateTimeField().to_representation(discarded.timestamp),
            "refund_requested": refunded,
        }, headers={"Cache-Control": "private, no-store"})


class HostEventCreditOrderCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = CreateHostEventCreditOrderSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        order = create_host_event_credit_order(
            request.user,
            credits_count=serializer.validated_data["credits_count"],
        )
        return Response(
            {
                "id": str(order.id),
                "order_id": order.razorpay_order_id,
                "key_id": order.razorpay_key_id,
                "amount_paise": order.amount_paise,
                "currency": order.currency,
                "credits_count": order.credits_count,
                "unit_price": str(order.unit_price),
                "total_price": f"{(order.unit_price * order.credits_count):.2f}",
            },
            status=status.HTTP_201_CREATED,
            headers={"Cache-Control": "private, no-store"},
        )


class HostEventCreditOrderVerifyView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        serializer = VerifyPartnerPaymentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        order, remaining_credits, credited_now = verify_host_event_credit_order(
            request.user,
            pk,
            **serializer.validated_data,
        )
        if order is None:
            raise NotFound("Credit order not found.")
        return Response(
            {
                "id": str(order.id),
                "status": order.status,
                "credits_count": order.credits_count,
                "credited_now": credited_now,
                "remaining_credits": remaining_credits,
                "pricing": dashboard_pricing_data(request.user),
            },
            headers={"Cache-Control": "private, no-store"},
        )


class PartnerRazorpayWebhookView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        secret = settings.RAZORPAY_WEBHOOK_SECRET
        if not secret:
            raise BillingUnavailable()
        sync_razorpay_webhook(request.body, request.headers.get("X-Razorpay-Signature", ""), secret)
        return Response(status=status.HTTP_204_NO_CONTENT)
