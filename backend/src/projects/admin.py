from django.contrib import admin

# Register your models here.
from projects.models import EventProject, EventProjectDocument, EventVendor


class EventProjectDocumentInline(admin.TabularInline):
    model = EventProjectDocument
    extra = 0
    readonly_fields = ("id", "original_filename", "file_size", "uploaded_at")


class EventVendorInline(admin.TabularInline):
    model = EventVendor
    extra = 0
    readonly_fields = ("id", "status", "created_by", "confirmed_by", "confirmed_at", "created_at", "updated_at")


@admin.register(EventProject)
class EventProjectAdmin(admin.ModelAdmin):
    list_display = (
        "project_name",
        "owner",
        "status",
        "event_segment",
        "event_city",
        "proposed_date",
        "created_at",
    )
    list_filter = ("status", "event_format", "currency", "event_country")
    search_fields = ("project_name", "organiser_name", "official_email", "event_city")
    readonly_fields = ("id", "created_at", "updated_at")
    inlines = [EventProjectDocumentInline, EventVendorInline]

    def save_formset(self, request, form, formset, change):
        if formset.model is not EventVendor:
            return super().save_formset(request, form, formset, change)
        assignments = formset.save(commit=False)
        for assignment in formset.deleted_objects:
            assignment.delete()
        for assignment in assignments:
            if assignment._state.adding:
                assignment.created_by = request.user
            assignment.save()
        formset.save_m2m()


@admin.register(EventVendor)
class EventVendorAdmin(admin.ModelAdmin):
    list_display = (
        "project",
        "partner",
        "service_type",
        "status",
        "agreed_budget",
        "created_at",
    )
    list_filter = ("service_type", "status", "created_at")
    search_fields = (
        "project__project_name", "vendor__business_name", "partner__username",
        "partner__event_manager_profile__business_name", "notes",
    )
    readonly_fields = ("id", "status", "created_by", "confirmed_by", "confirmed_at", "created_at", "updated_at")

    def save_model(self, request, obj, form, change):
        if not change:
            obj.created_by = request.user
        super().save_model(request, obj, form, change)


