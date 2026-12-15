from django.urls import path

from .views import (
    HostAndPartnerPricingView,
    PartnerRazorpayWebhookView,
    PartnerSubscriptionActionView,
    PartnerSubscriptionView,
    SignupOptionsView,
)

urlpatterns = [
    path('pricing/', HostAndPartnerPricingView.as_view(), name='dashboard-pricing'),
    path('signup-options/', SignupOptionsView.as_view(), name='signup-options'),
    path('partner-subscriptions/', PartnerSubscriptionView.as_view(), name='choose-partner-plan'),
    path('partner-subscriptions/<uuid:pk>/sync/', PartnerSubscriptionActionView.as_view(), name='sync-partner-subscription'),
    path('partner-subscriptions/<uuid:pk>/verify/', PartnerSubscriptionActionView.as_view(verify=True), name='verify-partner-payment'),
    path('partner-subscriptions/<uuid:pk>/cancel/', PartnerSubscriptionActionView.as_view(cancel=True), name='cancel-partner-subscription'),
    path('partner-subscriptions/<int:pk>/sync/', PartnerSubscriptionActionView.as_view(), name='sync-partner-subscription'),
    path('partner-subscriptions/<int:pk>/cancel/', PartnerSubscriptionActionView.as_view(cancel=True), name='cancel-partner-subscription'),
    path('partner-subscriptions/razorpay-webhook/', PartnerRazorpayWebhookView.as_view(), name='partner-razorpay-webhook'),
]
