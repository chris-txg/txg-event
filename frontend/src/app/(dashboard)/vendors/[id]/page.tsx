'use client';

import React, { useState, Suspense } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  BadgeCheck,
  Briefcase,
  Compass,
  FolderPlus,
  Globe,
  Mail,
  MapPin,
  Phone,
  Copy,
  Check,
  Send,
  X,
} from 'lucide-react';
import { vendorClientService } from '@/features/vendors/services/vendorClientService';
import { projectClientService } from '@/features/projects/services/projectClientService';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { APP_ROUTES } from '@/config/endpoints';
import { vendorInquirySchema } from '@/features/vendors/schemas/inquiry.schema';
import { getTodayDateString } from '@/lib/utils/formValidation';
import { Spinner } from '@/components/ui/Spinner';
import { Button } from '@/components/ui/Button';
import { BackButton } from '@/components/ui/BackButton';
import { Alert } from '@/components/ui/Alert';
import { PhoneInput } from '@/components/ui/PhoneInput';
import { useToast } from '@/components/ui/Toast';

function VendorDetailContent() {
  const params = useParams();
  const vendorId = params?.id as string;
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [isInquiryOpen, setIsInquiryOpen] = useState(false);
  const [isShortlistOpen, setIsShortlistOpen] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Inquiry form state
  const [projectId, setProjectId] = useState('');
  const [senderNameInput, setSenderName] = useState<string | null>(null);
  const [senderEmailInput, setSenderEmail] = useState<string | null>(null);
  const [senderPhoneInput, setSenderPhone] = useState<string | null>(null);
  const senderName = senderNameInput ?? (user ? `${user.first_name || ''} ${user.last_name || ''}`.trim() || user.username : '');
  const senderEmail = senderEmailInput ?? user?.email ?? '';
  const senderPhone = senderPhoneInput ?? (user?.phone_number || user?.phone || '');
  const [eventDate, setEventDate] = useState('');
  const [estimatedGuests, setEstimatedGuests] = useState('');
  const [estimatedBudget, setEstimatedBudget] = useState('');
  const [message, setMessage] = useState('');
  const [inquiryErrors, setInquiryErrors] = useState<Record<string, string>>({});
  const [touchedFields, setTouchedFields] = useState<Record<string, boolean>>({});
  const [inquiryModalError, setInquiryModalError] = useState<string | null>(null);
  const [isSubmittingInquiry, setIsSubmittingInquiry] = useState(false);

  // Shortlist form state
  const [shortlistProjectId, setShortlistProjectId] = useState('');
  const [shortlistCategoryId, setShortlistCategoryId] = useState('');
  const [shortlistNotes, setShortlistNotes] = useState('');
  const [shortlistFieldError, setShortlistFieldError] = useState<string | null>(null);
  const [shortlistModalError, setShortlistModalError] = useState<string | null>(null);
  const [isShortlisting, setIsShortlisting] = useState(false);

  const { data: vendor, isLoading, isError } = useQuery({
    queryKey: ['vendor-detail', vendorId],
    queryFn: async () => {
      const res = await vendorClientService.getVendorById(vendorId);
      if (!res.ok || !res.data) throw new Error('Vendor not found');
      return res.data;
    },
    enabled: Boolean(vendorId),
  });

  const { data: myProjects = [] } = useQuery({
    queryKey: ['projects', 'selector'],
    queryFn: async () => {
      const res = await projectClientService.getProjects({ page_size: 50 });
      if (!res.ok || !res.data) return [];
      return res.data.results ?? [];
    },
    enabled: Boolean(user),
  });

  type InquiryFieldKey =
    | 'sender_name'
    | 'sender_email'
    | 'sender_phone'
    | 'event_date'
    | 'estimated_guests'
    | 'estimated_budget'
    | 'message';

  const validateInquiryField = (field: InquiryFieldKey, value: string) => {
    const fieldSchema = vendorInquirySchema.shape[field];
    const result = fieldSchema.safeParse(value);
    setInquiryErrors((prev) => {
      const next = { ...prev };
      if (result.success) {
        delete next[field];
      } else {
        next[field] = result.error.issues[0]?.message || 'Invalid value';
      }
      return next;
    });
  };

  const handleFieldBlur = (field: InquiryFieldKey, value: string) => {
    setTouchedFields((prev) => ({ ...prev, [field]: true }));
    validateInquiryField(field, value);
  };

  const handleFieldChange = (
    field: InquiryFieldKey,
    value: string,
    setter: (value: string) => void
  ) => {
    setter(value);
    setInquiryModalError(null);
    if (touchedFields[field] || inquiryErrors[field]) {
      validateInquiryField(field, value);
    }
  };

  const handleSelectProject = async (nextProjectId: string) => {
    setProjectId(nextProjectId);
    setInquiryModalError(null);
    if (!nextProjectId) return;

    const listItem = myProjects.find((p) => p.id === nextProjectId);
    if (listItem?.proposed_date) {
      setEventDate(listItem.proposed_date);
      validateInquiryField('event_date', listItem.proposed_date);
    }

    const res = await projectClientService.getProjectById(nextProjectId);
    if (res.ok && res.data) {
      const detail = res.data;
      if (detail.proposed_date) {
        setEventDate(detail.proposed_date);
        validateInquiryField('event_date', detail.proposed_date);
      }
      if (detail.expected_attendance) {
        const guests = String(detail.expected_attendance);
        setEstimatedGuests(guests);
        validateInquiryField('estimated_guests', guests);
      }
      if (detail.estimated_budget_range) {
        const budget = detail.currency
          ? `${detail.currency} ${detail.estimated_budget_range}`
          : detail.estimated_budget_range;
        setEstimatedBudget(budget);
        validateInquiryField('estimated_budget', budget);
      }
    }
  };

  const handleSendInquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setInquiryErrors({});
    setInquiryModalError(null);

    const parsed = vendorInquirySchema.safeParse({
      project_id: projectId || null,
      sender_name: senderName,
      sender_email: senderEmail,
      sender_phone: senderPhone,
      event_date: eventDate,
      estimated_guests: estimatedGuests,
      estimated_budget: estimatedBudget,
      message,
    });

    if (!parsed.success) {
      const fieldErrs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] || '');
        if (key && !fieldErrs[key]) {
          fieldErrs[key] = issue.message;
        }
      }
      setInquiryErrors(fieldErrs);
      return;
    }

    setIsSubmittingInquiry(true);
    try {
      const res = await vendorClientService.sendInquiry(vendorId, {
        project_id: projectId || null,
        sender_name: parsed.data.sender_name,
        sender_email: parsed.data.sender_email,
        sender_phone: parsed.data.sender_phone,
        event_date: parsed.data.event_date || null,
        estimated_guests: parsed.data.estimated_guests ? Number(parsed.data.estimated_guests) : null,
        estimated_budget: parsed.data.estimated_budget || undefined,
        message: parsed.data.message,
      });
      if (!res.ok) {
        if (typeof res.error === 'object' && res.error && !('detail' in res.error)) {
          const backendErrs: Record<string, string> = {};
          const nonFieldMsgs: string[] = [];
          for (const [k, v] of Object.entries(res.error as Record<string, unknown>)) {
            const msg = Array.isArray(v) ? String(v[0]) : String(v);
            if (k === 'non_field_errors') {
              nonFieldMsgs.push(msg);
            } else {
              backendErrs[k] = msg;
            }
          }
          setInquiryErrors(backendErrs);
          const errSummary =
            nonFieldMsgs[0] ||
            Object.values(backendErrs)[0] ||
            'Please fix the highlighted fields before sending.';
          setInquiryModalError(errSummary);
          toast.error(errSummary);
        } else {
          const errMsg =
            typeof res.error === 'object' && res.error && 'detail' in res.error
              ? String((res.error as { detail: unknown }).detail)
              : 'Failed to send inquiry. Please verify your inputs.';
          setInquiryModalError(errMsg);
          toast.error(errMsg);
        }
        return;
      }
      setFeedback({ type: 'success', text: 'Inquiry sent! The vendor has been notified.' });
      toast.success('Inquiry sent! The vendor has been notified.');
      setIsInquiryOpen(false);
      setProjectId('');
      setEventDate('');
      setEstimatedGuests('');
      setEstimatedBudget('');
      setMessage('');
      setInquiryErrors({});
      setTouchedFields({});
      setInquiryModalError(null);
      queryClient.invalidateQueries({ queryKey: ['vendor-inquiries'] });
      queryClient.invalidateQueries({ queryKey: ['vendor-inquiries-new-count'] });
    } catch {
      const errMsg = 'Unable to send inquiry right now. Please try again.';
      setInquiryModalError(errMsg);
      toast.error(errMsg);
    } finally {
      setIsSubmittingInquiry(false);
    }
  };

  const handleShortlist = async (e: React.FormEvent) => {
    e.preventDefault();
    setShortlistFieldError(null);
    setShortlistModalError(null);
    if (!shortlistProjectId) {
      setShortlistFieldError('Please select a project.');
      return;
    }
    setFeedback(null);
    setIsShortlisting(true);
    try {
      const res = await vendorClientService.assignVendorToProject(shortlistProjectId, {
        vendor_id: vendorId,
        category_id: shortlistCategoryId || vendor?.categories[0]?.id,
        status: 'INQUIRY_SENT',
        notes: shortlistNotes,
      });
      if (!res.ok) {
        const errMsg =
          typeof res.error === 'object' && res.error && 'vendor_id' in res.error
            ? String((res.error as { vendor_id: unknown }).vendor_id)
            : typeof res.error === 'object' && res.error && 'detail' in res.error
              ? String((res.error as { detail: unknown }).detail)
              : 'Could not send project request to this vendor.';
        setShortlistModalError(errMsg);
        toast.error(errMsg);
        return;
      }
      const successMsg =
        'Project request sent! Once the vendor accepts, they will appear in your Project Vendors list.';
      setFeedback({ type: 'success', text: successMsg });
      toast.success('Project request sent to vendor.');
      setIsShortlistOpen(false);
      setShortlistProjectId('');
      setShortlistNotes('');
      setShortlistModalError(null);
    } catch {
      const errMsg = 'Unable to send project request right now. Please try again.';
      setShortlistModalError(errMsg);
      toast.error(errMsg);
    } finally {
      setIsShortlisting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="py-24 flex flex-col items-center justify-center">
        <Spinner size="lg" />
        <p className="text-xs text-[#75666D] mt-3">Loading vendor profile...</p>
      </div>
    );
  }

  if (isError || !vendor) {
    return (
      <div className="bg-rose-50 border border-rose-200 rounded-2xl p-8 text-center max-w-lg mx-auto my-12 space-y-3">
        <h3 className="text-base font-bold text-rose-900">Vendor Not Found</h3>
        <BackButton
          fallbackHref={APP_ROUTES.VENDORS}
          className="inline-flex items-center justify-center rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
        >
          Back to Vendor Marketplace
        </BackButton>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fadeIn text-left w-full">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-xs text-[#75666D]">
        <BackButton
          fallbackHref={APP_ROUTES.VENDORS}
          className="inline-flex items-center gap-1 hover:text-[#762D46] font-medium"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back</span>
        </BackButton>
        <span>/</span>
        <span className="font-semibold text-[#30232A] truncate">{vendor.business_name}</span>
      </div>

      {feedback && (
        <Alert variant={feedback.type === 'success' ? 'success' : 'error'}>
          {feedback.text}
        </Alert>
      )}

      {/* Main Profile Card */}
      <div className="bg-white rounded-2xl border border-[#E9DDE1] p-6 sm:p-8 shadow-xs space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-[#F8EFF2]">
          <div className="space-y-2">
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#FAF0F4] text-[#762D46] border border-[#E9DDE1]">
              {vendor.category_display || 'No service categories listed'}
            </span>
            <h1 className="text-2xl font-bold text-[#30232A] flex items-center gap-2">
              <span>{vendor.business_name}</span>
              {vendor.is_verified_vendor && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <BadgeCheck className="w-3.5 h-3.5" />
                  Verified
                </span>
              )}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {vendor.phone_number && (
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(vendor.phone_number || '');
                  setCopiedPhone(true);
                  setTimeout(() => setCopiedPhone(false), 2000);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 text-xs font-bold transition-colors cursor-pointer"
                title="Copy phone number"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>{vendor.phone_number}</span>
                {copiedPhone ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-emerald-700" />
                )}
              </button>
            )}
            <Button variant="outline" size="sm" onClick={() => setIsShortlistOpen(true)}>
              <FolderPlus className="w-4 h-4 mr-1.5" />
              <span>Send Project Request</span>
            </Button>
            <Button variant="primary" size="sm" onClick={() => setIsInquiryOpen(true)}>
              <Mail className="w-4 h-4 mr-1.5" />
              <span>Send Inquiry</span>
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div className="p-3.5 rounded-xl bg-[#FBF7F8] border border-[#E9DDE1] space-y-1">
            <p className="text-[#75666D] font-medium flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-[#762D46]" />
              Location
            </p>
            <p className="font-bold text-[#30232A]">
              {[vendor.city, vendor.state, vendor.country].filter(Boolean).join(', ') || 'Not specified'}
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-[#FBF7F8] border border-[#E9DDE1] space-y-1">
            <p className="text-[#75666D] font-medium flex items-center gap-1">
              <Briefcase className="w-3.5 h-3.5 text-[#762D46]" />
              Experience
            </p>
            <p className="font-bold text-[#30232A]">{vendor.years_in_business} Years in Business</p>
          </div>

          <div className="p-3.5 rounded-xl bg-[#FBF7F8] border border-[#E9DDE1] space-y-1">
            <p className="text-[#75666D] font-medium flex items-center gap-1">
              <Compass className="w-3.5 h-3.5 text-[#762D46]" />
              Service Coverage
            </p>
            <p className="font-bold text-[#30232A]">Up to {vendor.service_radius_km} km</p>
          </div>
        </div>

        {vendor.description && (
          <div className="space-y-1.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#421827]">
              About This Vendor
            </h2>
            <p className="text-sm text-[#30232A] leading-relaxed whitespace-pre-line">
              {vendor.description}
            </p>
          </div>
        )}

        {vendor.website && (
          <div className="pt-2">
            <a
              href={vendor.website}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#762D46] hover:underline"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{vendor.website}</span>
            </a>
          </div>
        )}
      </div>

      {/* Send Inquiry Modal */}
      {isInquiryOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-[#E9DDE1] space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#F0E6EA] pb-3">
              <h3 className="text-base font-bold text-[#30232A]">
                Send Inquiry to {vendor.business_name}
              </h3>
              <button
                type="button"
                onClick={() => setIsInquiryOpen(false)}
                className="p-1.5 rounded-lg hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSendInquiry} noValidate className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[#30232A] mb-1">
                  Link Event Project (Optional)
                </label>
                <select
                  value={projectId}
                  onChange={(e) => handleSelectProject(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E9DDE1] bg-[#FBF7F8]"
                >
                  <option value="">-- No specific project --</option>
                  {myProjects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.project_name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#30232A] mb-1">Your Name *</label>
                  <input
                    type="text"
                    required
                    maxLength={150}
                    value={senderName}
                    onChange={(e) => handleFieldChange('sender_name', e.target.value, setSenderName)}
                    onBlur={(e) => handleFieldBlur('sender_name', e.target.value)}
                    placeholder="Your full name"
                    className={`w-full px-3 py-2 rounded-xl border ${
                      inquiryErrors.sender_name ? 'border-rose-400 bg-rose-50/30' : 'border-[#E9DDE1]'
                    }`}
                  />
                  {inquiryErrors.sender_name && (
                    <p className="text-[11px] text-rose-600 mt-1">{inquiryErrors.sender_name}</p>
                  )}
                </div>
                <div>
                  <label className="block font-semibold text-[#30232A] mb-1">Email *</label>
                  <input
                    type="email"
                    required
                    value={senderEmail}
                    onChange={(e) => handleFieldChange('sender_email', e.target.value, setSenderEmail)}
                    onBlur={(e) => handleFieldBlur('sender_email', e.target.value)}
                    placeholder="you@example.com"
                    className={`w-full px-3 py-2 rounded-xl border ${
                      inquiryErrors.sender_email ? 'border-rose-400 bg-rose-50/30' : 'border-[#E9DDE1]'
                    }`}
                  />
                  {inquiryErrors.sender_email && (
                    <p className="text-[11px] text-rose-600 mt-1">{inquiryErrors.sender_email}</p>
                  )}
                </div>
              </div>

              <div>
                <PhoneInput
                  label="Phone"
                  required
                  value={senderPhone}
                  onChange={(val) => handleFieldChange('sender_phone', val, setSenderPhone)}
                  onBlur={() => handleFieldBlur('sender_phone', senderPhone)}
                  error={inquiryErrors.sender_phone}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-[#30232A] mb-1">Event Date</label>
                  <input
                    type="date"
                    min={getTodayDateString()}
                    value={eventDate}
                    onChange={(e) => handleFieldChange('event_date', e.target.value, setEventDate)}
                    onBlur={(e) => handleFieldBlur('event_date', e.target.value)}
                    className={`w-full px-3 py-2 rounded-xl border ${
                      inquiryErrors.event_date ? 'border-rose-400 bg-rose-50/30' : 'border-[#E9DDE1]'
                    }`}
                  />
                  {inquiryErrors.event_date && (
                    <p className="text-[11px] text-rose-600 mt-1">{inquiryErrors.event_date}</p>
                  )}
                </div>
                <div>
                  <label className="block font-semibold text-[#30232A] mb-1">
                    Estimated Guests
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={7}
                    value={estimatedGuests}
                    onChange={(e) => {
                      const digitsOnly = e.target.value.replace(/\D/g, '');
                      handleFieldChange('estimated_guests', digitsOnly, setEstimatedGuests);
                    }}
                    onBlur={(e) => handleFieldBlur('estimated_guests', e.target.value)}
                    placeholder="e.g. 250"
                    className={`w-full px-3 py-2 rounded-xl border ${
                      inquiryErrors.estimated_guests ? 'border-rose-400 bg-rose-50/30' : 'border-[#E9DDE1]'
                    }`}
                  />
                  {inquiryErrors.estimated_guests && (
                    <p className="text-[11px] text-rose-600 mt-1">{inquiryErrors.estimated_guests}</p>
                  )}
                </div>
                <div>
                  <label className="block font-semibold text-[#30232A] mb-1">
                    Estimated Budget
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={estimatedBudget}
                    onChange={(e) => handleFieldChange('estimated_budget', e.target.value, setEstimatedBudget)}
                    onBlur={(e) => handleFieldBlur('estimated_budget', e.target.value)}
                    placeholder="e.g. INR 1,50,000"
                    className={`w-full px-3 py-2 rounded-xl border ${
                      inquiryErrors.estimated_budget ? 'border-rose-400 bg-rose-50/30' : 'border-[#E9DDE1]'
                    }`}
                  />
                  {inquiryErrors.estimated_budget && (
                    <p className="text-[11px] text-rose-600 mt-1">{inquiryErrors.estimated_budget}</p>
                  )}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-semibold text-[#30232A]">Message *</label>
                  <span className="text-[11px] text-[#75666D]">
                    {message.trim().length} / 2000 (min 10 chars)
                  </span>
                </div>
                <textarea
                  rows={3}
                  required
                  maxLength={2000}
                  value={message}
                  onChange={(e) => handleFieldChange('message', e.target.value, setMessage)}
                  onBlur={(e) => handleFieldBlur('message', e.target.value)}
                  placeholder="Describe your event requirements (min 10 characters)..."
                  className={`w-full px-3 py-2 rounded-xl border ${
                    inquiryErrors.message ? 'border-rose-400 bg-rose-50/30' : 'border-[#E9DDE1]'
                  }`}
                />
                {inquiryErrors.message && (
                  <p className="text-[11px] text-rose-600 mt-1">{inquiryErrors.message}</p>
                )}
              </div>

              {inquiryModalError && (
                <Alert variant="error">{inquiryModalError}</Alert>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setIsInquiryOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" size="sm" isLoading={isSubmittingInquiry}>
                  <Send className="w-3.5 h-3.5 mr-1.5" />
                  <span>Send Inquiry</span>
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Shortlist to Project Modal */}
      {isShortlistOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#E9DDE1] space-y-4">
            <div className="flex items-center justify-between border-b border-[#F0E6EA] pb-3">
              <h3 className="text-base font-bold text-[#30232A]">Send Project Join Request</h3>
              <button
                type="button"
                onClick={() => setIsShortlistOpen(false)}
                className="p-1.5 rounded-lg hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleShortlist} noValidate className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[#30232A] mb-1">Select Project *</label>
                <select
                  required
                  value={shortlistProjectId}
                  onChange={(e) => {
                    setShortlistProjectId(e.target.value);
                    setShortlistFieldError(null);
                    setShortlistModalError(null);
                  }}
                  className={`w-full px-3 py-2 rounded-xl border bg-[#FBF7F8] ${
                    shortlistFieldError ? 'border-rose-400 bg-rose-50/30' : 'border-[#E9DDE1]'
                  }`}
                >
                  <option value="">-- Choose a project --</option>
                  {myProjects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.project_name}
                    </option>
                  ))}
                </select>
                {shortlistFieldError && (
                  <p className="text-[11px] text-rose-600 mt-1">{shortlistFieldError}</p>
                )}
              </div>

              <div>
                <label htmlFor="assignment-service-category" className="block font-semibold text-[#30232A] mb-1">
                  Service Category
                </label>
                <select
                  id="assignment-service-category"
                  disabled={!vendor.categories.length}
                  value={shortlistCategoryId || vendor.categories[0]?.id || ''}
                  onChange={(e) => {
                    setShortlistCategoryId(e.target.value);
                    setShortlistModalError(null);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-[#E9DDE1]"
                >
                  {!vendor.categories.length && <option value="">No service category available</option>}
                  {vendor.categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-[#30232A] mb-1">Notes</label>
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={shortlistNotes}
                  onChange={(e) => {
                    setShortlistNotes(e.target.value);
                    setShortlistModalError(null);
                  }}
                  placeholder="Optional internal notes..."
                  className="w-full px-3 py-2 rounded-xl border border-[#E9DDE1]"
                />
              </div>

              {shortlistModalError && (
                <Alert variant="error">{shortlistModalError}</Alert>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setIsShortlistOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" size="sm" isLoading={isShortlisting}>
                  Send Request
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function VendorDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="py-24 flex flex-col items-center justify-center">
          <Spinner size="lg" />
          <p className="text-xs text-[#75666D] mt-3">Loading vendor profile...</p>
        </div>
      }
    >
      <VendorDetailContent />
    </Suspense>
  );
}
