'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Plus,
  Trash2,
  Check,
  AlertCircle,
  Send,
  Calendar,
  CreditCard,
  ShieldCheck,
  Clock,
  FileText,
  Loader2,
} from 'lucide-react';
import {
  BudgetFitContext,
  StructuredQuotationDetails,
  StructuredQuotationPayload,
} from '@/features/vendors/types/vendor.types';
import { QuotationBudgetFitMeter } from '@/features/vendors/components/QuotationBudgetFitRating';

interface DraftLineItem {
  id: string;
  name: string;
  qty: string;
  unit: string;
  rate: string;
}

const UNIT_OPTIONS = [
  'Package',
  'Day',
  'Hour',
  'Plate',
  'Person',
  'Unit',
  'Sq.ft',
  'Set',
  'Trip',
];

const PAYMENT_SCHEDULES: Array<{
  key: string;
  label: string;
  advancePercent: number;
}> = [
  { key: '30-70', label: '30% Advance • 70% on Event Day', advancePercent: 30 },
  { key: '50-50', label: '50% Advance • 50% on Event Day', advancePercent: 50 },
  { key: '25-50-25', label: '25% Booking • 50% Pre-Event • 25% Post-Event', advancePercent: 25 },
  { key: '100-0', label: '100% Full Advance on Confirmation', advancePercent: 100 },
];

const CANCELLATION_POLICIES = [
  'Flexible — Full refund up to 14 days before event',
  'Standard — 50% refund up to 7 days before event',
  'Strict — Advance is non-refundable once confirmed',
];

const INPUT_CLASS =
  'w-full px-3 py-2 text-xs sm:text-[13px] rounded-xl border border-[#E3D1DA] bg-[#FCF8FA] text-[#2E101B] placeholder:text-[#9C8991] transition-all focus:bg-white focus:outline-none focus:border-[#762D46] focus:ring-[3px] focus:ring-[#762D46]/12';

function getDefaultValidUntil(): string {
  const date = new Date();
  date.setDate(date.getDate() + 7);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function formatINR(amount: number): string {
  return `₹${amount.toLocaleString('en-IN', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function makeItemId(): string {
  return `li-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export interface QuotationBuilderDrawerProps {
  open: boolean;
  onClose: () => void;
  eventName?: string | null;
  counterpartyName?: string | null;
  isVendor: boolean;
  budgetFitContext?: BudgetFitContext | null;
  initialQuotation?: StructuredQuotationDetails | null;
  isSubmitting?: boolean;
  onSubmit: (data: {
    body: string;
    quotationAmount: number;
    quotationDetails: StructuredQuotationPayload;
  }) => void;
}

export function QuotationBuilderDrawer({
  open,
  onClose,
  eventName,
  counterpartyName,
  isVendor,
  budgetFitContext,
  initialQuotation,
  isSubmitting = false,
  onSubmit,
}: QuotationBuilderDrawerProps) {
  const [title, setTitle] = useState('');
  const [validUntil, setValidUntil] = useState(getDefaultValidUntil);
  const [items, setItems] = useState<DraftLineItem[]>([
    { id: 'initial-1', name: '', qty: '1', unit: 'Package', rate: '' },
  ]);
  const [discountType, setDiscountType] = useState<'flat' | 'percent'>('flat');
  const [discountValue, setDiscountValue] = useState('');
  const [paymentKey, setPaymentKey] = useState<string>('50-50');
  const [cancellationPolicy, setCancellationPolicy] = useState<string>(CANCELLATION_POLICIES[1]);
  const [deliveryTimeline, setDeliveryTimeline] = useState('');
  const [inclusions, setInclusions] = useState<string[]>([]);
  const [inclusionDraft, setInclusionDraft] = useState('');
  const [exclusions, setExclusions] = useState<string[]>([]);
  const [exclusionDraft, setExclusionDraft] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isRendered, setIsRendered] = useState(open);
  const [isVisible, setIsVisible] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  // Smooth mount + slide/pop-in & slide-out animation lifecycle
  useEffect(() => {
    let raf1 = 0;
    let raf2 = 0;
    let closeTimer: ReturnType<typeof setTimeout> | undefined;

    if (open) {
      setIsRendered(true);
      raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          setIsVisible(true);
        });
      });
    } else {
      setIsVisible(false);
      closeTimer = setTimeout(() => {
        setIsRendered(false);
      }, 340);
    }

    return () => {
      if (raf1) window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
      if (closeTimer) clearTimeout(closeTimer);
    };
  }, [open]);

  // Hydrate or reset whenever the drawer opens
  useEffect(() => {
    if (!open) return;
    setFormError(null);
    setInclusionDraft('');
    setExclusionDraft('');

    if (initialQuotation) {
      setTitle(initialQuotation.title || '');
      setValidUntil(initialQuotation.valid_until || getDefaultValidUntil());
      setItems(
        initialQuotation.items.length > 0
          ? initialQuotation.items.map((it, idx) => ({
              id: `rev-${idx}-${Date.now()}`,
              name: it.name,
              qty: String(it.qty),
              unit: it.unit || 'Package',
              rate: String(it.rate),
            }))
          : [{ id: makeItemId(), name: '', qty: '1', unit: 'Package', rate: '' }]
      );
      setDiscountType(initialQuotation.discount_type || 'flat');
      setDiscountValue(
        initialQuotation.discount_value && initialQuotation.discount_value > 0
          ? String(initialQuotation.discount_value)
          : ''
      );
      const matchedSchedule = PAYMENT_SCHEDULES.find(
        (s) =>
          s.label === initialQuotation.payment_terms ||
          s.advancePercent === initialQuotation.advance_percent
      );
      setPaymentKey(matchedSchedule ? matchedSchedule.key : '50-50');
      setCancellationPolicy(
        initialQuotation.cancellation_policy || CANCELLATION_POLICIES[1]
      );
      setDeliveryTimeline(initialQuotation.delivery_timeline || '');
      setInclusions(initialQuotation.inclusions || []);
      setExclusions(initialQuotation.exclusions || []);
      setNotes(initialQuotation.notes || '');
    } else {
      setTitle('');
      setValidUntil(getDefaultValidUntil());
      setItems([{ id: makeItemId(), name: '', qty: '1', unit: 'Package', rate: '' }]);
      setDiscountType('flat');
      setDiscountValue('');
      setPaymentKey('50-50');
      setCancellationPolicy(CANCELLATION_POLICIES[1]);
      setDeliveryTimeline('');
      setInclusions([]);
      setExclusions([]);
      setNotes('');
    }
  }, [open, initialQuotation]);

  // Escape key & body scroll lock
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, isSubmitting, onClose]);

  const activePayment = useMemo(
    () => PAYMENT_SCHEDULES.find((p) => p.key === paymentKey) ?? PAYMENT_SCHEDULES[1],
    [paymentKey]
  );

  const totals = useMemo(() => {
    const subtotal = round2(
      items.reduce((sum, item) => {
        const qty = Number(item.qty);
        const rate = Number(item.rate);
        if (!Number.isFinite(qty) || !Number.isFinite(rate) || qty <= 0 || rate <= 0) {
          return sum;
        }
        return sum + qty * rate;
      }, 0)
    );

    const rawDiscount = Number(discountValue) || 0;
    let discountAmount = 0;
    if (rawDiscount > 0) {
      if (discountType === 'percent') {
        discountAmount = round2((subtotal * Math.min(100, rawDiscount)) / 100);
      } else {
        discountAmount = round2(Math.min(subtotal, rawDiscount));
      }
    }

    const grandTotal = round2(Math.max(0, subtotal - discountAmount));
    const advanceAmount = round2((grandTotal * activePayment.advancePercent) / 100);
    const balanceAmount = round2(grandTotal - advanceAmount);

    return {
      subtotal,
      discountAmount,
      grandTotal,
      advanceAmount,
      balanceAmount,
    };
  }, [items, discountType, discountValue, activePayment.advancePercent]);

  const handleItemChange = (id: string, field: keyof Omit<DraftLineItem, 'id'>, value: string) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, [field]: value } : it)));
    if (formError) setFormError(null);
  };

  const handleAddItem = () => {
    if (items.length >= 30) return;
    setItems((prev) => [...prev, { id: makeItemId(), name: '', qty: '1', unit: 'Package', rate: '' }]);
  };

  const handleRemoveItem = (id: string) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((it) => it.id !== id));
  };

  const showValidationError = (msg: string) => {
    setFormError(msg);
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const addTag = (kind: 'inclusion' | 'exclusion') => {
    if (kind === 'inclusion') {
      const cleaned = inclusionDraft.trim();
      if (!cleaned || inclusions.length >= 20) return;
      if (!inclusions.some((t) => t.toLowerCase() === cleaned.toLowerCase())) {
        setInclusions((prev) => [...prev, cleaned]);
      }
      setInclusionDraft('');
      if (formError) setFormError(null);
    } else {
      const cleaned = exclusionDraft.trim();
      if (!cleaned || exclusions.length >= 20) return;
      if (!exclusions.some((t) => t.toLowerCase() === cleaned.toLowerCase())) {
        setExclusions((prev) => [...prev, cleaned]);
      }
      setExclusionDraft('');
      if (formError) setFormError(null);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanedTitle = title.trim();
    if (cleanedTitle.length < 2) {
      showValidationError('Please enter a quotation title (at least 2 characters).');
      return;
    }

    const parsedItems: Array<{ name: string; qty: number; unit: string; rate: number }> = [];
    for (let i = 0; i < items.length; i += 1) {
      const row = items[i];
      const name = row.name.trim();
      const qty = Number(row.qty);
      const rate = Number(row.rate);

      if (!name) {
        showValidationError(`Please enter a description for line item #${i + 1}.`);
        return;
      }
      if (!Number.isFinite(qty) || qty <= 0) {
        showValidationError(`Line item "${name}" must have a quantity greater than 0.`);
        return;
      }
      if (!Number.isFinite(rate) || rate <= 0) {
        showValidationError(`Line item "${name}" must have a rate greater than ₹0.`);
        return;
      }
      parsedItems.push({
        name,
        qty,
        unit: row.unit.trim() || 'Package',
        rate,
      });
    }

    const rawDiscount = discountValue.trim() ? Number(discountValue) : 0;
    if (Number.isNaN(rawDiscount) || rawDiscount < 0) {
      showValidationError('Discount cannot be negative.');
      return;
    }
    if (discountType === 'percent' && rawDiscount > 100) {
      showValidationError('Percentage discount cannot exceed 100%.');
      return;
    }

    if (totals.grandTotal <= 0) {
      showValidationError('Total quotation must be greater than ₹0.');
      return;
    }

    const finalInclusions = [...inclusions];
    if (inclusionDraft.trim() && finalInclusions.length < 20) {
      const draft = inclusionDraft.trim();
      if (!finalInclusions.some((t) => t.toLowerCase() === draft.toLowerCase())) {
        finalInclusions.push(draft);
      }
    }
    if (finalInclusions.length === 0) {
      showValidationError("Please add at least one inclusion (what's included in this quotation).");
      return;
    }

    const finalExclusions = [...exclusions];
    if (exclusionDraft.trim() && finalExclusions.length < 20) {
      const draft = exclusionDraft.trim();
      if (!finalExclusions.some((t) => t.toLowerCase() === draft.toLowerCase())) {
        finalExclusions.push(draft);
      }
    }
    if (finalExclusions.length === 0) {
      showValidationError("Please add at least one exclusion (what's excluded from this quotation).");
      return;
    }

    const quotationDetails: StructuredQuotationPayload = {
      title: cleanedTitle,
      valid_until: validUntil.trim() || null,
      items: parsedItems,
      discount_type: discountType,
      discount_value: rawDiscount,
      gst_rate: 0,
      payment_terms: activePayment.label,
      advance_percent: activePayment.advancePercent,
      delivery_timeline: deliveryTimeline.trim(),
      cancellation_policy: cancellationPolicy,
      inclusions: finalInclusions,
      exclusions: finalExclusions,
      notes: notes.trim(),
    };

    onSubmit({
      body: notes.trim() || cleanedTitle,
      quotationAmount: totals.grandTotal,
      quotationDetails,
    });
  };

  if (!isRendered) return null;

  return (
    <div
      className={`fixed inset-0 z-[60] flex justify-end overflow-hidden ${
        isVisible ? 'pointer-events-auto' : 'pointer-events-none'
      }`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="quotation-drawer-title"
    >
      {/* Backdrop */}
      <div
        className={`fixed inset-0 bg-[#230B14]/45 backdrop-blur-[3px] transition-opacity duration-300 ease-out ${
          isVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
        onClick={() => {
          if (!isSubmitting) onClose();
        }}
      />

      {/* Slide-Over Panel */}
      <div
        className={`relative z-10 w-full max-w-[610px] h-full shadow-2xl border-l border-[#E2CCD6] flex flex-col services-canvas-bg transform-gpu will-change-transform transition-[transform,opacity] duration-[340ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isVisible
            ? 'translate-x-0 scale-100 opacity-100'
            : 'translate-x-full scale-[0.985] opacity-0'
        }`}
      >
        {/* 1. Editorial Dark Drawer Header */}
        <div className="quotation-drawer-hero relative px-6 py-5 text-white shrink-0 overflow-hidden">
          <div className="relative z-10 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              {/* Warm Ivory & Burgundy Rupee Emblem */}
              <div className="p-[1.5px] rounded-xl bg-gradient-to-br from-[#F7D79C]/80 via-[#F2B5C6]/70 to-[#9C4287]/70 shadow-md shrink-0">
                <div className="w-10 h-10 rounded-[10.5px] bg-gradient-to-br from-[#FFFDFB] to-[#F9ECEF] text-[#762D46] flex items-center justify-center font-extrabold text-base">
                  ₹
                </div>
              </div>

              <div className="min-w-0">
                <h2
                  id="quotation-drawer-title"
                  className="font-editorial text-xl font-bold tracking-tight text-white leading-tight truncate"
                >
                  {initialQuotation ? 'Propose Revised Quotation' : 'Create Structured Quotation'}
                </h2>
                <div className="flex flex-wrap items-center gap-2 mt-1.5">
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white/15 border border-white/20 text-rose-50 truncate max-w-[220px]">
                    {counterpartyName ? `To ${counterpartyName}` : 'Structured proposal'}
                  </span>
                  {eventName && (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-300/20 border border-amber-200/30 text-amber-100 truncate max-w-[240px]">
                      Event: {eventName}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Mathematically Centered Close Button inside Concentric Celestial Rings */}
            <div className="relative inline-flex items-center justify-center shrink-0 mr-1">
              <svg
                aria-hidden="true"
                className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-48 h-48 opacity-28"
                viewBox="0 0 200 200"
                fill="none"
              >
                <g className="partner-orbit-cw">
                  <circle
                    cx="100"
                    cy="100"
                    r="82"
                    stroke="#FCE3B4"
                    strokeWidth="1"
                    strokeDasharray="4 6"
                  />
                  <circle cx="182" cy="100" r="3" fill="#FCE3B4" />
                </g>
                <g className="partner-orbit-ccw">
                  <circle
                    cx="100"
                    cy="100"
                    r="54"
                    stroke="#F8D2DB"
                    strokeWidth="0.9"
                    strokeDasharray="24 10 8 10"
                  />
                </g>
                <circle cx="100" cy="100" r="28" fill="#E5A93C" fillOpacity="0.20" />
              </svg>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={onClose}
                aria-label="Close quotation builder"
                className="relative z-10 w-9 h-9 rounded-full bg-[#361021]/75 hover:bg-[#4E1830]/90 border border-white/25 hover:border-[#F5CF8B]/65 text-white flex items-center justify-center backdrop-blur-md shadow-md transition-all cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* 2. Scrollable 3-Section Form Body over Topographic Waves */}
        <div ref={scrollContainerRef} className="relative flex-1 overflow-y-auto">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 services-pattern-topo opacity-95 min-h-full"
          />

          <form
            id="structured-quotation-form"
            onSubmit={handleSubmit}
            className="relative z-10 px-5 sm:px-6 py-5 space-y-5 pb-8"
          >
            {formError && (
              <div className="flex items-start gap-2 rounded-xl bg-rose-50/95 backdrop-blur-sm border border-rose-200 px-3.5 py-2.5 text-xs text-rose-800 shadow-sm">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                <span>{formError}</span>
              </div>
            )}

            {/* SECTION 1: Package & Cost Breakdown */}
            <section className="quotation-drawer-card rounded-2xl overflow-hidden">
              <div className="h-1 bg-gradient-to-r from-[#5B2360] via-[#9C4287] to-[#E5A93C]" />
              <div className="p-5 space-y-4">
                <div className="flex items-center gap-3 pb-3 border-b border-[#F2E6EB]">
                  <span className="w-7 h-7 rounded-xl bg-gradient-to-br from-[#5B2360] to-[#762D46] text-white text-xs font-bold inline-flex items-center justify-center shrink-0 shadow-sm">
                    1
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-[#2E101B]">
                      Package &amp; Cost Breakdown
                    </h3>
                    <p className="text-[11px] text-[#6B5A62]">
                      Itemize services and apply any optional discount.
                    </p>
                  </div>
                </div>

                {/* Title & Valid Until */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-8">
                    <label className="block text-[11px] font-bold text-[#30232A] mb-1.5">
                      Quotation Title <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      maxLength={180}
                      required
                      value={title}
                      onChange={(e) => {
                        setTitle(e.target.value);
                        if (formError) setFormError(null);
                      }}
                      placeholder="e.g. Complete AV, Lighting & Stage Setup"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label className="flex items-center gap-1 text-[11px] font-bold text-[#30232A] mb-1.5">
                      <Calendar className="w-3 h-3 text-[#A84A63]" />
                      <span>Valid Until</span>
                    </label>
                    <input
                      type="date"
                      value={validUntil}
                      onChange={(e) => setValidUntil(e.target.value)}
                      className={`${INPUT_CLASS} tabular-nums`}
                    />
                  </div>
                </div>

                {/* Itemized Line Items */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-bold text-[#30232A]">
                      Itemized Line Items <span className="text-rose-600">*</span>
                    </label>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FAF0F4] text-[#762D46] border border-[#E7CFD9] tabular-nums">
                      {items.length} {items.length === 1 ? 'item' : 'items'}
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {items.map((row, idx) => {
                      const rowTotal =
                        (Number(row.qty) > 0 ? Number(row.qty) : 0) *
                        (Number(row.rate) > 0 ? Number(row.rate) : 0);

                      return (
                        <div
                          key={row.id}
                          className="rounded-xl border border-[#EFE2E8] bg-[#FCF8FA] p-3 space-y-2.5"
                        >
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-bold text-[#9C858E] w-4 shrink-0 tabular-nums">
                              {idx + 1}.
                            </span>
                            <input
                              type="text"
                              maxLength={180}
                              required
                              value={row.name}
                              onChange={(e) => handleItemChange(row.id, 'name', e.target.value)}
                              placeholder="Service or deliverable (e.g. Line-Array Sound System)"
                              className="flex-1 min-w-0 px-3 py-1.5 text-xs rounded-lg border border-[#E3D1DA] bg-white text-[#2E101B] placeholder:text-[#9C8991] focus:outline-none focus:border-[#762D46] focus:ring-2 focus:ring-[#762D46]/15"
                            />
                            {items.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveItem(row.id)}
                                title="Remove item"
                                className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>

                          <div className="grid grid-cols-12 gap-2 pl-6 items-center">
                            <div className="col-span-3">
                              <label className="block text-[10px] font-semibold text-[#75666D] mb-0.5">
                                Qty
                              </label>
                              <input
                                type="number"
                                min="0.01"
                                step="any"
                                required
                                value={row.qty}
                                onChange={(e) => handleItemChange(row.id, 'qty', e.target.value)}
                                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#E3D1DA] bg-white text-[#2E101B] tabular-nums focus:outline-none focus:border-[#762D46] focus:ring-2 focus:ring-[#762D46]/15"
                              />
                            </div>
                            <div className="col-span-3">
                              <label className="block text-[10px] font-semibold text-[#75666D] mb-0.5">
                                Unit
                              </label>
                              <select
                                value={row.unit}
                                onChange={(e) => handleItemChange(row.id, 'unit', e.target.value)}
                                className="w-full px-2 py-1.5 text-xs rounded-lg border border-[#E3D1DA] bg-white text-[#2E101B] focus:outline-none focus:border-[#762D46] focus:ring-2 focus:ring-[#762D46]/15"
                              >
                                {UNIT_OPTIONS.map((unit) => (
                                  <option key={unit} value={unit}>
                                    {unit}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="col-span-3">
                              <label className="block text-[10px] font-semibold text-[#75666D] mb-0.5">
                                Rate (₹)
                              </label>
                              <input
                                type="number"
                                min="1"
                                step="0.01"
                                required
                                value={row.rate}
                                onChange={(e) => handleItemChange(row.id, 'rate', e.target.value)}
                                placeholder="0"
                                className="w-full px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-[#E3D1DA] bg-white text-[#2E101B] tabular-nums focus:outline-none focus:border-[#762D46] focus:ring-2 focus:ring-[#762D46]/15"
                              />
                            </div>
                            <div className="col-span-3 text-right">
                              <span className="block text-[10px] font-semibold text-[#75666D] mb-0.5">
                                Amount
                              </span>
                              <span className="text-xs font-extrabold text-[#2E101B] tabular-nums">
                                {formatINR(round2(rowTotal))}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={handleAddItem}
                    disabled={items.length >= 30}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-[#762D46] bg-[#FAF0F4] border border-[#E4CBD3] hover:bg-[#F3E0E8] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Line Item</span>
                  </button>
                </div>

                {/* Full-Width Optional Discount (No GST) */}
                <div className="pt-3 border-t border-[#F2E6EB]">
                  <label className="block text-[11px] font-bold text-[#30232A] mb-1.5">
                    Discount <span className="font-normal text-[#8E7D84]">(Optional)</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <div className="inline-flex rounded-xl border border-[#E2D0D9] bg-[#FCF8FA] p-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setDiscountType('flat')}
                        className={`px-3 py-1 rounded-lg text-xs transition-all cursor-pointer ${
                          discountType === 'flat'
                            ? 'font-bold bg-gradient-to-r from-[#5B2360] to-[#762D46] text-white'
                            : 'font-semibold text-[#6B5A62] hover:text-[#762D46]'
                        }`}
                      >
                        ₹
                      </button>
                      <button
                        type="button"
                        onClick={() => setDiscountType('percent')}
                        className={`px-3 py-1 rounded-lg text-xs transition-all cursor-pointer ${
                          discountType === 'percent'
                            ? 'font-bold bg-gradient-to-r from-[#5B2360] to-[#762D46] text-white'
                            : 'font-semibold text-[#6B5A62] hover:text-[#762D46]'
                        }`}
                      >
                        %
                      </button>
                    </div>
                    <input
                      type="number"
                      min="0"
                      max={discountType === 'percent' ? '100' : undefined}
                      step="0.01"
                      value={discountValue}
                      onChange={(e) => setDiscountValue(e.target.value)}
                      placeholder={discountType === 'percent' ? 'e.g. 10' : 'e.g. 5000'}
                      className={`${INPUT_CLASS} tabular-nums`}
                    />
                  </div>
                </div>

                {/* Live Cost Breakdown Ledger (Itemized Rows + Subtotal - Discount = Total Quotation) */}
                <div className="rounded-2xl bg-gradient-to-br from-[#FCF7F9] to-[#FDF9F4] border border-[#E8D6DE] p-4 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#8C7580] pb-1.5 border-b border-[#EFE1E7]">
                    <span>Cost Breakdown</span>
                    <span>Amount</span>
                  </div>

                  <div className="space-y-2">
                    {items.map((row, idx) => {
                      const qty = Number(row.qty) > 0 ? Number(row.qty) : 0;
                      const rate = Number(row.rate) > 0 ? Number(row.rate) : 0;
                      const lineAmt = round2(qty * rate);
                      const cleanedName = row.name.trim();

                      return (
                        <div key={`summary-${row.id}`} className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] font-bold text-[#9C858E] tabular-nums shrink-0">
                                {idx + 1}.
                              </span>
                              {cleanedName ? (
                                <span className="font-semibold text-[#2E101B] truncate">
                                  {cleanedName}
                                </span>
                              ) : (
                                <span className="italic text-[#9C8991]">
                                  Untitled item #{idx + 1}
                                </span>
                              )}
                            </div>
                            <p className="pl-4 text-[11px] text-[#7D6B73] tabular-nums mt-0.5">
                              {qty} {row.unit} × {formatINR(rate)}
                            </p>
                          </div>
                          <span className="font-bold text-[#2E101B] tabular-nums shrink-0">
                            {formatINR(lineAmt)}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="pt-2.5 border-t border-dashed border-[#E6D3DC] space-y-1.5">
                    <div className="flex items-center justify-between text-[#5F4F56]">
                      <span>Subtotal</span>
                      <span className="font-bold text-[#2E101B] tabular-nums">
                        {formatINR(totals.subtotal)}
                      </span>
                    </div>
                    {totals.discountAmount > 0 && (
                      <div className="flex items-center justify-between text-emerald-700">
                        <span>
                          Discount {discountType === 'percent' ? `(${discountValue}%)` : '(Flat)'}
                        </span>
                        <span className="font-bold tabular-nums">
                          −{formatINR(totals.discountAmount)}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-baseline justify-between pt-2.5 border-t border-[#E6D3DC]">
                    <span className="text-sm font-bold text-[#2E101B]">Total Quotation</span>
                    <span className="text-xl font-extrabold tracking-tight text-[#762D46] tabular-nums">
                      {formatINR(totals.grandTotal)}
                    </span>
                  </div>
                </div>

                {/* Host-only Live Budget Fit Meter */}
                {!isVendor && budgetFitContext && totals.grandTotal > 0 && (
                  <QuotationBudgetFitMeter
                    amount={totals.grandTotal}
                    context={budgetFitContext}
                    variant="live"
                  />
                )}
              </div>
            </section>

            {/* SECTION 2: Payment & Delivery Terms */}
            <section className="quotation-drawer-card rounded-2xl overflow-hidden">
              <div className="h-1 bg-gradient-to-r from-[#D95D52] via-[#762D46] to-[#E5A93C]" />
              <div className="p-5 space-y-4">
                <div className="flex items-center gap-3 pb-3 border-b border-[#F2E6EB]">
                  <span className="w-7 h-7 rounded-xl bg-gradient-to-br from-[#D95D52] to-[#C88A1E] text-white text-xs font-bold inline-flex items-center justify-center shrink-0 shadow-sm">
                    2
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-[#2E101B]">
                      Payment &amp; Delivery Terms
                    </h3>
                    <p className="text-[11px] text-[#6B5A62]">
                      Clarify advance milestone, cancellation policy, and setup timeline.
                    </p>
                  </div>
                </div>

                <div className="space-y-3.5">
                  <div>
                    <label className="flex items-center gap-1 text-[11px] font-bold text-[#30232A] mb-1.5">
                      <CreditCard className="w-3 h-3 text-[#A84A63]" />
                      <span>Payment Schedule</span>
                    </label>
                    <select
                      value={paymentKey}
                      onChange={(e) => setPaymentKey(e.target.value)}
                      className={`${INPUT_CLASS} font-medium`}
                    >
                      {PAYMENT_SCHEDULES.map((sched) => (
                        <option key={sched.key} value={sched.key}>
                          {sched.label}
                        </option>
                      ))}
                    </select>

                    {totals.grandTotal > 0 && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FAF0F4] border border-[#E4CBD3] text-[#762D46] font-semibold tabular-nums">
                          Advance ({activePayment.advancePercent}%):{' '}
                          <strong>{formatINR(totals.advanceAmount)}</strong>
                        </span>
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FCF8FA] border border-[#E2D0D9] text-[#5F4F56] font-semibold tabular-nums">
                          Balance: <strong>{formatINR(totals.balanceAmount)}</strong>
                        </span>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="flex items-center gap-1 text-[11px] font-bold text-[#30232A] mb-1.5">
                      <ShieldCheck className="w-3 h-3 text-[#A84A63]" />
                      <span>Cancellation Policy</span>
                    </label>
                    <select
                      value={cancellationPolicy}
                      onChange={(e) => setCancellationPolicy(e.target.value)}
                      className={`${INPUT_CLASS} font-medium`}
                    >
                      {CANCELLATION_POLICIES.map((pol) => (
                        <option key={pol} value={pol}>
                          {pol}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="flex items-center gap-1 text-[11px] font-bold text-[#30232A] mb-1.5">
                      <Clock className="w-3 h-3 text-[#A84A63]" />
                      <span>
                        Setup &amp; Delivery Window{' '}
                        <span className="font-normal text-[#8E7D84]">(Optional)</span>
                      </span>
                    </label>
                    <input
                      type="text"
                      maxLength={300}
                      value={deliveryTimeline}
                      onChange={(e) => setDeliveryTimeline(e.target.value)}
                      placeholder="e.g. Load-in 4 hours prior to event • Soundcheck 1 hour before"
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* SECTION 3: Inclusions, Exclusions & Notes */}
            <section className="quotation-drawer-card rounded-2xl overflow-hidden">
              <div className="h-1 bg-gradient-to-r from-[#1E8E73] via-[#5B2360] to-[#D95D52]" />
              <div className="p-5 space-y-4">
                <div className="flex items-center gap-3 pb-3 border-b border-[#F2E6EB]">
                  <span className="w-7 h-7 rounded-xl bg-gradient-to-br from-[#1E8E73] to-[#2B6E68] text-white text-xs font-bold inline-flex items-center justify-center shrink-0 shadow-sm">
                    3
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-[#2E101B]">
                      Inclusions, Exclusions &amp; Notes
                    </h3>
                    <p className="text-[11px] text-[#6B5A62]">
                      List at least one inclusion and one exclusion so scope is crystal clear.
                    </p>
                  </div>
                </div>

                <div className="space-y-4">
                  {/* Inclusions (Compulsory) */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-bold text-[#30232A]">
                        What&apos;s Included <span className="text-rose-600">*</span>
                      </label>
                      <span
                        className={`text-[10px] font-semibold ${
                          inclusions.length > 0 ? 'text-emerald-700' : 'text-[#8E7D84]'
                        }`}
                      >
                        {inclusions.length > 0
                          ? `${inclusions.length} added`
                          : 'Required — add at least 1'}
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={120}
                        value={inclusionDraft}
                        onChange={(e) => {
                          setInclusionDraft(e.target.value);
                          if (formError) setFormError(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addTag('inclusion');
                          }
                        }}
                        placeholder="e.g. On-site technician, transport & cabling"
                        className={`${INPUT_CLASS} flex-1`}
                      />
                      <button
                        type="button"
                        onClick={() => addTag('inclusion')}
                        className="px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 transition-colors cursor-pointer shrink-0"
                      >
                        Add
                      </button>
                    </div>
                    {inclusions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {inclusions.map((inc) => (
                          <span
                            key={inc}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200"
                          >
                            <Check className="w-3 h-3 shrink-0" />
                            <span>{inc}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setInclusions((prev) => prev.filter((item) => item !== inc))
                              }
                              className="text-emerald-600 hover:text-emerald-900 cursor-pointer"
                              aria-label={`Remove ${inc}`}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Exclusions (Compulsory) */}
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-bold text-[#30232A]">
                        What&apos;s Excluded <span className="text-rose-600">*</span>
                      </label>
                      <span
                        className={`text-[10px] font-semibold ${
                          exclusions.length > 0 ? 'text-rose-700' : 'text-[#8E7D84]'
                        }`}
                      >
                        {exclusions.length > 0
                          ? `${exclusions.length} added`
                          : 'Required — add at least 1'}
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={120}
                        value={exclusionDraft}
                        onChange={(e) => {
                          setExclusionDraft(e.target.value);
                          if (formError) setFormError(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addTag('exclusion');
                          }
                        }}
                        placeholder="e.g. Generator power, venue permissions"
                        className={`${INPUT_CLASS} flex-1`}
                      />
                      <button
                        type="button"
                        onClick={() => addTag('exclusion')}
                        className="px-3.5 py-2 rounded-xl text-xs font-bold bg-rose-50 text-rose-800 border border-rose-200 hover:bg-rose-100 transition-colors cursor-pointer shrink-0"
                      >
                        Add
                      </button>
                    </div>
                    {exclusions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {exclusions.map((exc) => (
                          <span
                            key={exc}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-800 border border-rose-200"
                          >
                            <X className="w-3 h-3 shrink-0" />
                            <span>{exc}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setExclusions((prev) => prev.filter((item) => item !== exc))
                              }
                              className="text-rose-600 hover:text-rose-900 cursor-pointer"
                              aria-label={`Remove ${exc}`}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Additional Notes (Optional) */}
                  <div className="pt-1">
                    <label className="flex items-center gap-1 text-[11px] font-bold text-[#30232A] mb-1.5">
                      <FileText className="w-3 h-3 text-[#A84A63]" />
                      <span>
                        Additional Notes{' '}
                        <span className="font-normal text-[#8E7D84]">(Optional)</span>
                      </span>
                    </label>
                    <textarea
                      rows={3}
                      maxLength={1500}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Any special terms, overtime rates, or clarifications..."
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
              </div>
            </section>
          </form>
        </div>

        {/* 3. Frosted Sticky Footer */}
        <div className="px-6 py-4 bg-white/95 backdrop-blur-md border-t border-[#E6D4DC] flex items-center justify-between gap-4 shrink-0 shadow-[0_-8px_24px_rgba(46,15,27,0.06)]">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-[#75666D]">Total Quotation</p>
            <p className="text-xl font-extrabold tracking-tight text-[#2E101B] tabular-nums leading-tight">
              {formatINR(totals.grandTotal)}
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-white border border-[#E2D0D9] hover:bg-stone-50 text-xs font-semibold text-[#5F4F56] transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="structured-quotation-form"
              disabled={totals.grandTotal <= 0 || isSubmitting}
              className="quotation-cta-glossy inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-white text-xs font-bold shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>{isSubmitting ? 'Sending...' : 'Send Quotation'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
