'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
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
  Lock,
} from 'lucide-react';
import { APP_ROUTES } from '@/config/endpoints';
import {
  BudgetFitContext,
  HostGstPreference,
  QuotationGstType,
  StructuredQuotationDetails,
  StructuredQuotationPayload,
} from '@/features/vendors/types/vendor.types';
import { QuotationBudgetFitMeter } from '@/features/vendors/components/QuotationBudgetFitRating';
import { isValidGSTIN } from '@/lib/utils/formValidation';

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

const GST_PRESETS = [0, 5, 12, 18, 28];

const GST_STATE_CODES: Record<string, string> = {
  '01': 'jammu and kashmir',
  '02': 'himachal pradesh',
  '03': 'punjab',
  '04': 'chandigarh',
  '05': 'uttarakhand',
  '06': 'haryana',
  '07': 'delhi',
  '08': 'rajasthan',
  '09': 'uttar pradesh',
  '10': 'bihar',
  '11': 'sikkim',
  '12': 'arunachal pradesh',
  '13': 'nagaland',
  '14': 'manipur',
  '15': 'mizoram',
  '16': 'tripura',
  '17': 'meghalaya',
  '18': 'assam',
  '19': 'west bengal',
  '20': 'jharkhand',
  '21': 'odisha',
  '22': 'chhattisgarh',
  '23': 'madhya pradesh',
  '24': 'gujarat',
  '26': 'dadra and nagar haveli and daman and diu',
  '27': 'maharashtra',
  '29': 'karnataka',
  '30': 'goa',
  '31': 'lakshadweep',
  '32': 'kerala',
  '33': 'tamil nadu',
  '34': 'puducherry',
  '35': 'andaman and nicobar islands',
  '36': 'telangana',
  '37': 'andhra pradesh',
  '38': 'ladakh',
};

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

function inferDefaultGstType(gstin: string, eventState?: string | null): QuotationGstType {
  if (!gstin || gstin.length < 2 || !eventState) return 'cgst_sgst';
  const vendorState = GST_STATE_CODES[gstin.slice(0, 2)];
  const cleanedEventState = eventState.trim().toLowerCase();
  if (!vendorState || !cleanedEventState) return 'cgst_sgst';
  return vendorState === cleanedEventState || cleanedEventState.includes(vendorState)
    ? 'cgst_sgst'
    : 'igst';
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

function formatRateLabel(rate: number): string {
  return Number.isInteger(rate) ? String(rate) : String(round2(rate));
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
  counterGstMode?: boolean;
  vendorGstNumber?: string | null;
  eventState?: string | null;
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
  counterGstMode = false,
  vendorGstNumber,
  eventState,
  budgetFitContext,
  initialQuotation,
  isSubmitting = false,
  onSubmit,
}: QuotationBuilderDrawerProps) {
  const normalizedGstin = (vendorGstNumber ?? '').trim().toUpperCase();
  const hasValidGstin = Boolean(isVendor && normalizedGstin && isValidGSTIN(normalizedGstin));

  const [title, setTitle] = useState('');
  const [validUntil, setValidUntil] = useState(getDefaultValidUntil);
  const [items, setItems] = useState<DraftLineItem[]>([
    { id: 'initial-1', name: '', qty: '1', unit: 'Package', rate: '' },
  ]);
  const [discountType, setDiscountType] = useState<'flat' | 'percent'>('flat');
  const [discountValue, setDiscountValue] = useState('');
  const [creditValue, setCreditValue] = useState('');
  const [gstRateInput, setGstRateInput] = useState<string>('0');
  const [cgstRateInput, setCgstRateInput] = useState<string>('0');
  const [sgstRateInput, setSgstRateInput] = useState<string>('0');
  const [gstType, setGstType] = useState<QuotationGstType>('cgst_sgst');
  const [hostGstPreference, setHostGstPreference] = useState<HostGstPreference>('exclusive');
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
  const gstBoxRef = useRef<HTMLDivElement | null>(null);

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

    const defaultGstType = inferDefaultGstType(normalizedGstin, eventState);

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
      setCreditValue(
        initialQuotation.credit_amount && initialQuotation.credit_amount > 0
          ? String(initialQuotation.credit_amount)
          : ''
      );
      const hydratedGstRate = hasValidGstin
        ? counterGstMode && Number(initialQuotation.gst_rate ?? 0) === 0
          ? 18
          : Number(initialQuotation.gst_rate ?? 0)
        : 0;
      const hydratedGstType: QuotationGstType =
        initialQuotation.gst_type === 'igst' || initialQuotation.gst_type === 'cgst_sgst'
          ? initialQuotation.gst_type
          : defaultGstType;
      const hydratedHalf = round2(hydratedGstRate / 2);
      const hydratedCgst =
        hydratedGstType === 'cgst_sgst'
          ? initialQuotation.cgst_rate != null && !(counterGstMode && Number(initialQuotation.gst_rate ?? 0) === 0)
            ? Number(initialQuotation.cgst_rate)
            : hydratedHalf
          : hydratedHalf;
      const hydratedSgst =
        hydratedGstType === 'cgst_sgst'
          ? initialQuotation.sgst_rate != null && !(counterGstMode && Number(initialQuotation.gst_rate ?? 0) === 0)
            ? Number(initialQuotation.sgst_rate)
            : hydratedHalf
          : hydratedHalf;

      setGstRateInput(formatRateLabel(hydratedGstRate));
      setCgstRateInput(formatRateLabel(hydratedCgst));
      setSgstRateInput(formatRateLabel(hydratedSgst));
      setGstType(hydratedGstType);
      setHostGstPreference(
        initialQuotation.gst_included_preference === 'inclusive' ? 'inclusive' : 'exclusive'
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
      setCreditValue('');
      setGstRateInput('0');
      setCgstRateInput('0');
      setSgstRateInput('0');
      setGstType(defaultGstType);
      setHostGstPreference('exclusive');
      setPaymentKey('50-50');
      setCancellationPolicy(CANCELLATION_POLICIES[1]);
      setDeliveryTimeline('');
      setInclusions([]);
      setExclusions([]);
      setNotes('');
    }
  }, [open, initialQuotation, hasValidGstin, normalizedGstin, eventState, counterGstMode]);

  // Smoothly scroll to the GST selector when Partner opens "+ Add GST & Counter"
  useEffect(() => {
    if (!open || !isVendor || !counterGstMode) return;
    const timer = window.setTimeout(() => {
      gstBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 360);
    return () => window.clearTimeout(timer);
  }, [open, isVendor, counterGstMode]);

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

  const parsedGstInput = Number(gstRateInput);
  const parsedCgstInput = Number(cgstRateInput);
  const parsedSgstInput = Number(sgstRateInput);

  const effectiveCgstRate =
    hasValidGstin && gstType === 'cgst_sgst' && Number.isFinite(parsedCgstInput) && parsedCgstInput > 0
      ? round2(Math.min(100, parsedCgstInput))
      : 0;
  const effectiveSgstRate =
    hasValidGstin && gstType === 'cgst_sgst' && Number.isFinite(parsedSgstInput) && parsedSgstInput > 0
      ? round2(Math.min(100, parsedSgstInput))
      : 0;
  const effectiveGstRate = !hasValidGstin
    ? 0
    : gstType === 'cgst_sgst'
      ? round2(effectiveCgstRate + effectiveSgstRate)
      : Number.isFinite(parsedGstInput) && parsedGstInput > 0
        ? round2(Math.min(100, parsedGstInput))
        : 0;

  const applyGstPresetOrTotal = (rawVal: string) => {
    setGstRateInput(rawVal);
    const num = Number(rawVal);
    if (Number.isFinite(num) && num >= 0) {
      const clamped = Math.min(100, num);
      const half = round2(clamped / 2);
      setCgstRateInput(formatRateLabel(half));
      setSgstRateInput(formatRateLabel(half));
    } else if (!rawVal.trim()) {
      setCgstRateInput('0');
      setSgstRateInput('0');
    }
    if (formError) setFormError(null);
  };

  const handleCgstChange = (rawVal: string) => {
    setCgstRateInput(rawVal);
    const c = Number.isFinite(Number(rawVal)) && Number(rawVal) > 0 ? Number(rawVal) : 0;
    const s = Number.isFinite(Number(sgstRateInput)) && Number(sgstRateInput) > 0 ? Number(sgstRateInput) : 0;
    setGstRateInput(formatRateLabel(round2(c + s)));
    if (formError) setFormError(null);
  };

  const handleSgstChange = (rawVal: string) => {
    setSgstRateInput(rawVal);
    const c = Number.isFinite(Number(cgstRateInput)) && Number(cgstRateInput) > 0 ? Number(cgstRateInput) : 0;
    const s = Number.isFinite(Number(rawVal)) && Number(rawVal) > 0 ? Number(rawVal) : 0;
    setGstRateInput(formatRateLabel(round2(c + s)));
    if (formError) setFormError(null);
  };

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

    const taxable = round2(Math.max(0, subtotal - discountAmount));
    let cgstAmount = 0;
    let sgstAmount = 0;
    let igstAmount = 0;
    let gstAmount = 0;
    if (effectiveGstRate > 0) {
      if (gstType === 'igst') {
        igstAmount = round2((taxable * effectiveGstRate) / 100);
        gstAmount = igstAmount;
      } else {
        cgstAmount = round2((taxable * effectiveCgstRate) / 100);
        sgstAmount = round2((taxable * effectiveSgstRate) / 100);
        gstAmount = round2(cgstAmount + sgstAmount);
      }
    }

    const grossTotal = round2(taxable + gstAmount);
    const rawCredit = Number(creditValue) || 0;
    const creditAmount = rawCredit > 0 ? round2(Math.min(grossTotal, rawCredit)) : 0;
    const grandTotal = round2(Math.max(0, grossTotal - creditAmount));
    const advanceAmount = round2((grandTotal * activePayment.advancePercent) / 100);
    const balanceAmount = round2(grandTotal - advanceAmount);

    return {
      subtotal,
      discountAmount,
      taxable,
      gstAmount,
      cgstAmount,
      sgstAmount,
      igstAmount,
      grossTotal,
      creditAmount,
      grandTotal,
      advanceAmount,
      balanceAmount,
    };
  }, [
    items,
    discountType,
    discountValue,
    creditValue,
    effectiveGstRate,
    effectiveCgstRate,
    effectiveSgstRate,
    gstType,
    activePayment.advancePercent,
  ]);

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

    if (hasValidGstin) {
      if (gstType === 'cgst_sgst') {
        if (
          (cgstRateInput.trim() && (Number.isNaN(parsedCgstInput) || parsedCgstInput < 0)) ||
          (sgstRateInput.trim() && (Number.isNaN(parsedSgstInput) || parsedSgstInput < 0))
        ) {
          showValidationError('CGST and SGST percentages cannot be negative.');
          return;
        }
        if (effectiveGstRate > 100) {
          showValidationError('Combined CGST + SGST percentage cannot exceed 100%.');
          return;
        }
      } else {
        if (gstRateInput.trim() && (Number.isNaN(parsedGstInput) || parsedGstInput < 0)) {
          showValidationError('GST percentage cannot be negative.');
          return;
        }
        if (parsedGstInput > 100) {
          showValidationError('GST percentage cannot exceed 100%.');
          return;
        }
      }
    }

    const rawCredit = creditValue.trim() ? Number(creditValue) : 0;
    if (Number.isNaN(rawCredit) || rawCredit < 0) {
      showValidationError('Credit deduction cannot be negative.');
      return;
    }
    if (rawCredit >= totals.grossTotal && totals.grossTotal > 0) {
      showValidationError('Credit deduction must be less than the quotation total.');
      return;
    }

    if (totals.grandTotal <= 0) {
      showValidationError('Net payable quotation total must be greater than ₹0.');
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
      gst_rate: effectiveGstRate,
      gst_type: effectiveGstRate > 0 ? gstType : 'cgst_sgst',
      cgst_rate: effectiveGstRate > 0 && gstType === 'cgst_sgst' ? effectiveCgstRate : null,
      sgst_rate: effectiveGstRate > 0 && gstType === 'cgst_sgst' ? effectiveSgstRate : null,
      gst_included_preference: !isVendor ? hostGstPreference : null,
      is_gst_counter_quote: Boolean(isVendor && counterGstMode),
      credit_amount: rawCredit,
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

  const summarySubParts: string[] = [];
  if (!isVendor) {
    summarySubParts.push(
      hostGstPreference === 'inclusive'
        ? 'Tagged as: Inclusive of GST'
        : 'Tagged as: Excl. GST (Vendor to add GST)'
    );
  } else if (effectiveGstRate > 0) {
    summarySubParts.push(
      gstType === 'igst'
        ? `Incl. ${formatRateLabel(effectiveGstRate)}% IGST`
        : `Incl. ${formatRateLabel(effectiveCgstRate)}% CGST + ${formatRateLabel(effectiveSgstRate)}% SGST`
    );
  }
  if (totals.creditAmount > 0) {
    summarySubParts.push('After credit');
  }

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
        className={`relative z-10 w-full max-w-[620px] h-full shadow-2xl border-l border-[#E2CCD6] flex flex-col services-canvas-bg transform-gpu will-change-transform transition-[transform,opacity] duration-[340ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isVisible
            ? 'translate-x-0 scale-100 opacity-100'
            : 'translate-x-full scale-[0.985] opacity-0'
        }`}
      >
        {/* 1. Editorial Dark Drawer Header */}
        <div className="quotation-drawer-hero relative px-6 py-5 text-white shrink-0 overflow-hidden">
          <div className="relative z-10 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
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
                  {isVendor && counterGstMode
                    ? 'Counter Quotation — Add GST'
                    : initialQuotation
                      ? 'Propose Revised Quotation'
                      : 'Create Structured Quotation'}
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

            {/* Mathematically Centered Close Button inside Spinning Concentric Celestial Rings */}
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

            {/* Counter-Quote Context Banner (when Vendor/Event Manager adds GST to a Host's quote) */}
            {isVendor && counterGstMode && initialQuotation && (
              <div className="rounded-2xl border border-[#DFC0CB] bg-gradient-to-r from-[#FAF0F4] to-[#FEF9F2] p-4 text-xs space-y-1.5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-extrabold text-[#762D46] uppercase tracking-wider text-[10px]">
                    Adding GST to Host&apos;s Quotation
                  </span>
                  {initialQuotation.gst_included_preference === 'inclusive' ? (
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-teal-50 text-teal-800 border border-teal-200">
                      Host Tag: Inclusive of GST
                    </span>
                  ) : (
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-900 border border-amber-200">
                      Host Tag: Excl. GST (Plus GST)
                    </span>
                  )}
                </div>
                <p className="text-[#4D3A43] leading-relaxed">
                  {initialQuotation.gst_included_preference === 'inclusive'
                    ? `Pre-filled with the Host's exact items (${formatINR(initialQuotation.grand_total)}). Note: Host tagged this offer as Inclusive of GST — adding GST on top will increase the payable total.`
                    : `Pre-filled with the Host's exact items (${formatINR(initialQuotation.grand_total)}). Select your applicable GST slab (CGST+SGST or IGST) below to add tax and send back your counter-quote.`}
                </p>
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
                      {isVendor
                        ? 'Itemize services, configure GST (CGST+SGST / IGST), discount, and credit deduction.'
                        : 'Itemize services and apply any optional discount or credit deduction.'}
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

                {/* Discount (Before Tax) & Credit Deduction Row */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-[#F2E6EB]">
                  <div>
                    <label className="block text-[11px] font-bold text-[#30232A] mb-1.5">
                      Discount{' '}
                      <span className="font-normal text-[#8E7D84]">
                        {isVendor ? '(Before Tax)' : '(Optional)'}
                      </span>
                    </label>
                    <div className="flex items-center gap-1.5">
                      <div className="inline-flex rounded-xl border border-[#E2D0D9] bg-[#FCF8FA] p-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => setDiscountType('flat')}
                          className={`px-2.5 py-1 rounded-lg text-xs transition-all cursor-pointer ${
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
                          className={`px-2.5 py-1 rounded-lg text-xs transition-all cursor-pointer ${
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
                        onChange={(e) => {
                          setDiscountValue(e.target.value);
                          if (formError) setFormError(null);
                        }}
                        placeholder={discountType === 'percent' ? 'e.g. 10' : 'e.g. 5000'}
                        className={`${INPUT_CLASS} tabular-nums`}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[#30232A] mb-1.5">
                      Credit Deduction (₹){' '}
                      <span className="font-normal text-[#8E7D84]">(Optional)</span>
                    </label>
                    <div className="flex items-center rounded-xl border border-[#E3D1DA] bg-[#FCF8FA] focus-within:bg-white focus-within:border-[#762D46] focus-within:ring-[3px] focus-within:ring-[#762D46]/12 transition-all overflow-hidden">
                      <span className="pl-3 pr-2 text-xs font-extrabold text-indigo-700 select-none shrink-0">
                        ₹
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={creditValue}
                        onChange={(e) => {
                          setCreditValue(e.target.value);
                          if (formError) setFormError(null);
                        }}
                        placeholder="e.g. 10000"
                        className="w-full bg-transparent py-2 pr-3 text-xs sm:text-[13px] text-[#2E101B] placeholder:text-[#9C8991] focus:outline-none tabular-nums"
                      />
                    </div>
                  </div>
                </div>

                {/* HOST-ONLY GST Preference Tag (Shown ONLY for Event Hosts) */}
                {!isVendor && (
                  <div className="rounded-2xl border border-[#E8D7DF] bg-gradient-to-br from-[#FCF7F9] to-[#FDF9F3] p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[#2E101B]">
                        Does this quotation include GST? <span className="text-rose-600">*</span>
                      </span>
                      <span className="text-[10px] font-semibold text-[#8C7580]">
                        Shown as a tag to the partner
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setHostGstPreference('exclusive')}
                        className={`text-left p-3 rounded-xl transition-all cursor-pointer ${
                          hostGstPreference === 'exclusive'
                            ? 'border-2 border-[#762D46] bg-[#FAF0F4]'
                            : 'border border-[#E2D0D9] bg-white hover:border-[#C59AAE]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-xs ${
                              hostGstPreference === 'exclusive'
                                ? 'font-extrabold text-[#762D46]'
                                : 'font-bold text-[#2E101B]'
                            }`}
                          >
                            Excluding GST (Plus GST)
                          </span>
                          <span
                            className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${
                              hostGstPreference === 'exclusive'
                                ? 'bg-[#762D46] text-white'
                                : 'border border-[#D4BDC7]'
                            }`}
                          >
                            {hostGstPreference === 'exclusive' && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#6B5A62] mt-1">
                          Amount is before tax — partner can counter by adding GST.
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => setHostGstPreference('inclusive')}
                        className={`text-left p-3 rounded-xl transition-all cursor-pointer ${
                          hostGstPreference === 'inclusive'
                            ? 'border-2 border-[#17725C] bg-[#F2FBF8]'
                            : 'border border-[#E2D0D9] bg-white hover:border-[#C59AAE]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-xs ${
                              hostGstPreference === 'inclusive'
                                ? 'font-extrabold text-[#17725C]'
                                : 'font-bold text-[#2E101B]'
                            }`}
                          >
                            Including GST
                          </span>
                          <span
                            className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${
                              hostGstPreference === 'inclusive'
                                ? 'bg-[#17725C] text-white'
                                : 'border border-[#D4BDC7]'
                            }`}
                          >
                            {hostGstPreference === 'inclusive' && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#6B5A62] mt-1">
                          Quoted total already covers GST (all-inclusive budget).
                        </p>
                      </button>
                    </div>
                  </div>
                )}

                {/* GSTIN-Gated GST & Tax Split Box (Partners Only — Hidden for Event Hosts) */}
                {isVendor && (
                  <div
                    ref={gstBoxRef}
                    className={`rounded-2xl border bg-[#FCF8FA] p-4 space-y-3 transition-colors ${
                      counterGstMode ? 'border-[#762D46]/70 ring-2 ring-[#762D46]/12' : 'border-[#E8D7DF]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[#2E101B]">
                        GST &amp; Tax Split
                      </span>
                      {hasValidGstin ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 font-mono">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          <span>GSTIN: {normalizedGstin}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                          <Lock className="w-3 h-3" />
                          <span>GSTIN Required</span>
                        </span>
                      )}
                    </div>

                    {!hasValidGstin ? (
                      <div className="rounded-xl bg-amber-50/90 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 space-y-1">
                        <p className="font-bold">GST locked — valid GSTIN required on profile</p>
                        <p className="text-[11px] text-amber-800/90">
                          Add your 15-character GSTIN in{' '}
                          <Link
                            href={APP_ROUTES.PROFILE}
                            onClick={onClose}
                            className="underline font-bold text-[#762D46] hover:text-[#4D1B2D]"
                          >
                            Business Profile
                          </Link>{' '}
                          to charge CGST + SGST or IGST on quotations.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {/* GST Slab Presets + Custom Total GST % Input */}
                        <div className="space-y-2">
                          <span className="block text-[10px] font-bold uppercase tracking-wider text-[#8C7580]">
                            GST Slab (%) — Select preset or enter custom
                          </span>
                          <div className="grid grid-cols-5 gap-1.5">
                            {GST_PRESETS.map((rate) => {
                              const active =
                                effectiveGstRate === rate &&
                                (gstType === 'igst' ||
                                  (effectiveCgstRate === round2(rate / 2) &&
                                    effectiveSgstRate === round2(rate / 2)));
                              return (
                                <button
                                  key={rate}
                                  type="button"
                                  onClick={() => applyGstPresetOrTotal(String(rate))}
                                  className={`py-1.5 rounded-xl text-xs border transition-all cursor-pointer tabular-nums ${
                                    active
                                      ? 'font-bold border-[#762D46] bg-gradient-to-r from-[#5B2360] to-[#762D46] text-white'
                                      : 'font-semibold border-[#E2D0D9] bg-white text-[#5F4F56] hover:border-[#762D46]'
                                  }`}
                                >
                                  {rate}%
                                </button>
                              );
                            })}
                          </div>

                          {/* Custom Total GST % Input */}
                          <div className="flex items-center gap-2 pt-0.5">
                            <label
                              htmlFor="custom-gst-rate"
                              className="text-[11px] font-semibold text-[#5F4F56] shrink-0"
                            >
                              Custom GST %
                            </label>
                            <div className="flex items-center rounded-xl border border-[#E3D1DA] bg-white focus-within:border-[#762D46] focus-within:ring-2 focus-within:ring-[#762D46]/15 overflow-hidden w-28">
                              <input
                                id="custom-gst-rate"
                                type="number"
                                min="0"
                                max="100"
                                step="0.01"
                                value={gstRateInput}
                                onChange={(e) => applyGstPresetOrTotal(e.target.value)}
                                placeholder="0"
                                className="w-full bg-transparent pl-3 pr-1 py-1.5 text-xs font-bold text-[#2E101B] focus:outline-none tabular-nums"
                              />
                              <span className="pr-2.5 text-xs font-bold text-[#8C7580] select-none">
                                %
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* CGST + SGST vs IGST Toggle + Custom CGST/SGST Inputs */}
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-[#8C7580]">
                              Tax Split Type
                            </span>
                            {effectiveGstRate > 0 && (
                              <span className="text-[10px] font-semibold text-[#762D46] tabular-nums">
                                {gstType === 'igst'
                                  ? `Inter-State: ${formatRateLabel(effectiveGstRate)}% IGST`
                                  : `Intra-State: ${formatRateLabel(effectiveCgstRate)}% CGST + ${formatRateLabel(effectiveSgstRate)}% SGST`}
                              </span>
                            )}
                          </div>
                          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-white border border-[#E2D0D9]">
                            <button
                              type="button"
                              onClick={() => {
                                setGstType('cgst_sgst');
                                const total = Number.isFinite(parsedGstInput) && parsedGstInput > 0 ? parsedGstInput : 0;
                                if (effectiveCgstRate + effectiveSgstRate !== round2(total)) {
                                  const half = round2(total / 2);
                                  setCgstRateInput(formatRateLabel(half));
                                  setSgstRateInput(formatRateLabel(half));
                                }
                              }}
                              className={`py-1.5 px-3 rounded-lg text-xs transition-all cursor-pointer ${
                                gstType === 'cgst_sgst'
                                  ? 'font-bold bg-gradient-to-r from-[#5B2360] to-[#762D46] text-white'
                                  : 'font-semibold text-[#5F4F56] hover:text-[#762D46]'
                              }`}
                            >
                              CGST + SGST{' '}
                              <span className="font-normal opacity-85 hidden sm:inline">
                                (Intra-State)
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setGstType('igst')}
                              className={`py-1.5 px-3 rounded-lg text-xs transition-all cursor-pointer ${
                                gstType === 'igst'
                                  ? 'font-bold bg-gradient-to-r from-[#5B2360] to-[#762D46] text-white'
                                  : 'font-semibold text-[#5F4F56] hover:text-[#762D46]'
                              }`}
                            >
                              IGST{' '}
                              <span className="font-normal opacity-80 hidden sm:inline">
                                (Inter-State)
                              </span>
                            </button>
                          </div>

                          {/* Custom CGST % & SGST % Inputs (Editable when Intra-State) */}
                          {gstType === 'cgst_sgst' && (
                            <div className="grid grid-cols-2 gap-2.5 pt-0.5">
                              <div>
                                <label
                                  htmlFor="custom-cgst-rate"
                                  className="block text-[10px] font-bold uppercase tracking-wider text-[#8C7580] mb-1"
                                >
                                  Custom CGST (%)
                                </label>
                                <div className="flex items-center rounded-xl border border-[#E3D1DA] bg-white focus-within:border-[#762D46] focus-within:ring-2 focus-within:ring-[#762D46]/15 overflow-hidden">
                                  <input
                                    id="custom-cgst-rate"
                                    type="number"
                                    min="0"
                                    max="100"
                                    step="0.01"
                                    value={cgstRateInput}
                                    onChange={(e) => handleCgstChange(e.target.value)}
                                    placeholder="0"
                                    className="w-full bg-transparent pl-3 pr-1 py-1.5 text-xs font-bold text-[#2E101B] focus:outline-none tabular-nums"
                                  />
                                  <span className="pr-2.5 text-xs font-bold text-[#8C7580] select-none">
                                    %
                                  </span>
                                </div>
                              </div>

                              <div>
                                <label
                                  htmlFor="custom-sgst-rate"
                                  className="block text-[10px] font-bold uppercase tracking-wider text-[#8C7580] mb-1"
                                >
                                  Custom SGST (%)
                                </label>
                                <div className="flex items-center rounded-xl border border-[#E3D1DA] bg-white focus-within:border-[#762D46] focus-within:ring-2 focus-within:ring-[#762D46]/15 overflow-hidden">
                                  <input
                                    id="custom-sgst-rate"
                                    type="number"
                                    min="0"
                                    max="100"
                                    step="0.01"
                                    value={sgstRateInput}
                                    onChange={(e) => handleSgstChange(e.target.value)}
                                    placeholder="0"
                                    className="w-full bg-transparent pl-3 pr-1 py-1.5 text-xs font-bold text-[#2E101B] focus:outline-none tabular-nums"
                                  />
                                  <span className="pr-2.5 text-xs font-bold text-[#8C7580] select-none">
                                    %
                                  </span>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Live Itemized Cost Breakdown Ledger */}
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
                        <div
                          key={`summary-${row.id}`}
                          className="flex items-start justify-between gap-3"
                        >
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

                    {totals.discountAmount > 0 && effectiveGstRate > 0 && (
                      <div className="flex items-center justify-between text-[#5F4F56] pt-1 border-t border-[#EFE1E7]">
                        <span>Taxable Value</span>
                        <span className="font-semibold text-[#2E101B] tabular-nums">
                          {formatINR(totals.taxable)}
                        </span>
                      </div>
                    )}

                    {effectiveGstRate > 0 && gstType === 'cgst_sgst' && (
                      <>
                        {effectiveCgstRate > 0 && (
                          <div className="flex items-center justify-between text-[#5F4F56]">
                            <span>CGST ({formatRateLabel(effectiveCgstRate)}%)</span>
                            <span className="font-semibold text-[#2E101B] tabular-nums">
                              {formatINR(totals.cgstAmount)}
                            </span>
                          </div>
                        )}
                        {effectiveSgstRate > 0 && (
                          <div className="flex items-center justify-between text-[#5F4F56]">
                            <span>SGST ({formatRateLabel(effectiveSgstRate)}%)</span>
                            <span className="font-semibold text-[#2E101B] tabular-nums">
                              {formatINR(totals.sgstAmount)}
                            </span>
                          </div>
                        )}
                      </>
                    )}

                    {effectiveGstRate > 0 && gstType === 'igst' && (
                      <div className="flex items-center justify-between text-[#5F4F56]">
                        <span>IGST ({formatRateLabel(effectiveGstRate)}%)</span>
                        <span className="font-semibold text-[#2E101B] tabular-nums">
                          {formatINR(totals.igstAmount)}
                        </span>
                      </div>
                    )}

                    {totals.creditAmount > 0 && (
                      <div className="flex items-center justify-between text-indigo-700 pt-1 border-t border-[#EFE1E7]">
                        <span>Credit Deduction</span>
                        <span className="font-bold tabular-nums">
                          −{formatINR(totals.creditAmount)}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-baseline justify-between pt-2.5 border-t border-[#E6D3DC] gap-2">
                    <div>
                      <span className="text-sm font-bold text-[#2E101B]">
                        {effectiveGstRate > 0 || totals.creditAmount > 0
                          ? 'Net Payable Total'
                          : 'Total Quotation'}
                      </span>
                      {summarySubParts.length > 0 && (
                        <span className="block text-[10px] font-medium text-[#7D6B73]">
                          {summarySubParts.join(' • ')}
                        </span>
                      )}
                    </div>
                    <span className="text-xl font-extrabold tracking-tight text-[#762D46] tabular-nums shrink-0">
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
            <p className="text-[11px] font-semibold text-[#75666D] truncate">
              {!isVendor
                ? hostGstPreference === 'inclusive'
                  ? 'Total Quotation (Inclusive of GST)'
                  : 'Total Quotation (Excl. GST)'
                : effectiveGstRate > 0
                  ? `Net Payable (incl. ${formatRateLabel(effectiveGstRate)}% GST)`
                  : totals.creditAmount > 0
                    ? 'Net Payable (after credit)'
                    : 'Total Quotation'}
            </p>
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
              <span>
                {isSubmitting
                  ? 'Sending...'
                  : isVendor && counterGstMode
                    ? 'Send GST Counter-Quote'
                    : 'Send Quotation'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
