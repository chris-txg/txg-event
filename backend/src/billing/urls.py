from django.urls import path

from .views import (
    HostAndPartnerPricingView,
    HostEventCreditOrderCreateView,
    HostEventCreditOrderVerifyView,
    PartnerRenewalActivationView,
    PartnerRazorpayWebhookView,
    PartnerSubscriptionActionView,
    PartnerSubscriptionView,
    SignupOptionsView,
)

urlpatterns = [
    path('pricing/', HostAndPartnerPricingView.as_view(), name='dashboard-pricing'),
    path('host-event-credits/orders/', HostEventCreditOrderCreateView.as_view(), name='create-host-event-credit-order'),
    path('host-event-credits/orders/<uuid:pk>/verify/', HostEventCreditOrderVerifyView.as_view(), name='verify-host-event-credit-order'),
    path('signup-options/', SignupOptionsView.as_view(), name='signup-options'),
    path('partner-subscriptions/', PartnerSubscriptionView.as_view(), name='choose-partner-plan'),
    path('partner-subscriptions/<uuid:pk>/sync/', PartnerSubscriptionActionView.as_view(), name='sync-partner-subscription'),
    path('partner-subscriptions/<uuid:pk>/verify/', PartnerSubscriptionActionView.as_view(verify=True), name='verify-partner-payment'),
    path('partner-subscriptions/<uuid:pk>/activate/', PartnerRenewalActivationView.as_view(), name='activate-partner-renewal'),
    path('partner-subscriptions/<uuid:pk>/cancel/', PartnerSubscriptionActionView.as_view(cancel=True), name='cancel-partner-subscription'),
    path('partner-subscriptions/<int:pk>/sync/', PartnerSubscriptionActionView.as_view(), name='sync-partner-subscription'),
    path('partner-subscriptions/<int:pk>/cancel/', PartnerSubscriptionActionView.as_view(cancel=True), name='cancel-partner-subscription'),
    path('partner-subscriptions/razorpay-webhook/', PartnerRazorpayWebhookView.as_view(), name='partner-razorpay-webhook'),
]
