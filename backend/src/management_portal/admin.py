
from django.contrib import admin
from management_portal.models import (
    HostPricing,
    PartnerCategory,
    PartnerPlan,
    PartnerSubscription,
    HostEventCreditTransaction,
)

admin.site.register(HostPricing)
admin.site.register(PartnerPlan)
admin.site.register(PartnerCategory)
admin.site.register(PartnerSubscription)
admin.site.register(HostEventCreditTransaction)