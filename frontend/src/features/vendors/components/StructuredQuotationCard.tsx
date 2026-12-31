'use client';

import React, { useState } from 'react';
import {
  BadgeIndianRupee,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  CreditCard,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  BudgetFitContext,
  QuotationStatus,
  StructuredQuotationDetails,
} from '@/features/vendors/types/vendor.types';
import { QuotationBudgetFitMeter } from '@/features/vendors/components/QuotationBudgetFitRating';
import { Button } from '@/components/ui/Button';

function formatINR(amount: number): string {
  return `₹${amount.toLocaleString('en-IN', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatValidDate(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export interface StructuredQuotationCardProps {
  details: StructuredQuotationDetails;
  fallbackAmount: number;
  status: QuotationStatus;
  isMine: boolean;
  isVendor: boolean;
  canRespond: boolean;
  canModifyAccepted: boolean;
  budgetFitContext?: BudgetFitContext | null;
  formattedTime: string;
  statusTick?: React.ReactNode;
  isMutating: boolean;
  onAccept: () => void;
  onDecline: () => void;
  onCounterAddGst?: () => void;
  onProposeRevised: () => void;
  onCancelAgreement: () => void;
}

export function StructuredQuotationCard({
  details,
  fallbackAmount,
  status,
  isMine,
  isVendor,
  canRespond,
  canModifyAccepted,
  budgetFitContext,
  formattedTime,
  statusTick,
  isMutating,
  onAccept,
  onDecline,
  onCounterAddGst,
  onProposeRevised,
  onCancelAgreement,
}: StructuredQuotationCardProps) {
  const [expanded, setExpanded] = useState(false);

  const effectiveStatus = status || 'PENDING';
  const grandTotal =
    Number.isFinite(Number(details.grand_total)) && Number(details.grand_total) > 0
      ? Number(details.grand_total)
      : fallbackAmount;
  const validLabel = formatValidDate(details.valid_until);
  const itemCount = details.items?.length ?? 0;
  const gstRate = Number(details.gst_rate ?? 0);
  const gstAmount = Number(details.gst_amount ?? 0);
  const gstType = details.gst_type === 'igst' ? 'igst' : 'cgst_sgst';
  const halfRate = gstRate / 2;
  const cgstRate = details.cgst_rate != null ? Number(details.cgst_rate) : halfRate;
  const sgstRate = details.sgst_rate != null ? Number(details.sgst_rate) : halfRate;
  const cgstAmount =
    details.cgst_amount != null
      ? Number(details.cgst_amount)
      : Math.round((gstAmount / 2 + Number.EPSILON) * 100) / 100;
  const sgstAmount =
    details.sgst_amount != null
      ? Number(details.sgst_amount)
      : Math.round((gstAmount - cgstAmount + Number.EPSILON) * 100) / 100;
  const igstRate = details.igst_rate != null ? Number(details.igst_rate) : gstRate;
  const igstAmount = details.igst_amount != null ? Number(details.igst_amount) : gstAmount;
  const creditAmount = Number(details.credit_amount ?? 0);
  const taxableValue = Math.max(
    0,
    Math.round(((Number(details.subtotal ?? 0) - Number(details.discount_amount ?? 0)) + Number.EPSILON) * 100) / 100
  );
  const fmtRate = (r: number) => (Number.isInteger(r) ? String(r) : String(Math.round(r * 100) / 100));

  const cardTheme =
    effectiveStatus === 'ACCEPTED'
      ? 'bg-gradient-to-b from-white to-[#F2FBF8] border-[#BDE5DA] shadow-sm'
      : effectiveStatus === 'CANCELLED'
        ? 'bg-rose-50/60 border-rose-200 shadow-xs'
        : effectiveStatus === 'DECLINED' || effectiveStatus === 'SUPERSEDED'
          ? 'bg-stone-50 border-stone-200 shadow-xs'
          : 'bg-gradient-to-b from-white to-[#FDF7F9] border-[#E6CAD4] shadow-md';

  const topRibbon =
    effectiveStatus === 'ACCEPTED'
      ? 'bg-gradient-to-r from-[#136954] to-[#1E8E73]'
      : effectiveStatus === 'CANCELLED'
        ? 'bg-gradient-to-r from-rose-500 to-rose-400'
        : effectiveStatus === 'DECLINED' || effectiveStatus === 'SUPERSEDED'
          ? 'bg-stone-300'
          : 'bg-gradient-to-r from-[#5B2360] via-[#762D46] to-[#E5A93C]';

  const badgeTheme =
    effectiveStatus === 'ACCEPTED'
      ? 'bg-[#DEF3ED] text-[#17725C]'
      : effectiveStatus === 'DECLINED' || effectiveStatus === 'CANCELLED'
        ? 'bg-rose-100 text-rose-700'
        : effectiveStatus === 'SUPERSEDED'
          ? 'bg-stone-200 text-stone-700'
          : 'bg-[#FEF6E6] text-[#9E6514] border border-[#F2D59B]';

  return (
    <div className={`w-full max-w-[440px] rounded-2xl border overflow-hidden ${cardTheme}`}>
      {/* Top Status Accent Ribbon */}
      <div className={`h-1.5 w-full ${topRibbon}`} />

      {/* Header Strip */}
      <div className="px-4 py-2.5 flex items-center justify-between gap-2 border-b border-black/5">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#762D46] shrink-0">
            <BadgeIndianRupee className="w-3.5 h-3.5" />
            <span>
              {isMine
                ? details.is_gst_counter_quote
                  ? 'Your GST Counter-Quote'
                  : 'Your Quotation'
                : details.is_gst_counter_quote
                  ? 'GST Counter-Quote'
                  : 'Quotation Offer'}
            </span>
          </span>
          {details.quote_ref && (
            <span className="px-1.5 py-0.5 rounded bg-white/80 border border-black/10 font-mono text-[10px] font-semibold text-[#594951] truncate">
              {details.quote_ref}
            </span>
          )}
        </div>
        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase shrink-0 ${badgeTheme}`}>
          {effectiveStatus}
        </span>
      </div>

      {/* Main Summary */}
      <div className="p-4 space-y-3">
        <div className="space-y-1">
          <h4 className="text-sm font-bold text-[#30232A] leading-snug break-words">
            {details.title}
          </h4>
          <div className="flex items-baseline justify-between gap-2 flex-wrap">
            <span className="text-2xl font-extrabold tracking-tight text-[#30232A] tabular-nums">
              {formatINR(grandTotal)}
            </span>
            <span className="text-[11px] font-medium text-[#75666D]">
              {gstRate > 0
                ? gstType === 'igst'
                  ? `Incl. ${fmtRate(igstRate)}% IGST • `
                  : `Incl. ${[
                      cgstRate > 0 ? `${fmtRate(cgstRate)}% CGST` : '',
                      sgstRate > 0 ? `${fmtRate(sgstRate)}% SGST` : '',
                    ]
                      .filter(Boolean)
                      .join(' + ')} • `
                : ''}
              {creditAmount > 0 ? 'After credit • ' : ''}
              {itemCount} {itemCount === 1 ? 'item' : 'items'}
            </span>
          </div>
        </div>

        {/* Key Metadata Chips */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {details.gst_included_preference === 'inclusive' && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-teal-50 border border-teal-200 text-teal-800 text-[10px] font-bold">
              <Check className="w-3 h-3 shrink-0" />
              <span>Host Tag: Inclusive of GST</span>
            </span>
          )}
          {details.gst_included_preference === 'exclusive' && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-[10px] font-bold">
              <span>+ Host Tag: Excl. GST (Partner to add GST)</span>
            </span>
          )}
          {validLabel && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/85 border border-black/10 text-[#594951]">
              <Calendar className="w-3 h-3 text-[#A84A63]" />
              <span>Valid till {validLabel}</span>
            </span>
          )}
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/85 border border-black/10 text-[#594951]">
            <CreditCard className="w-3 h-3 text-[#A84A63]" />
            <span>
              {details.advance_percent}% Advance ({formatINR(details.advance_amount)})
            </span>
          </span>
          {gstRate > 0 && details.vendor_gst_number && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50/90 border border-emerald-200 text-emerald-800 font-mono text-[10px] font-semibold">
              GSTIN: {details.vendor_gst_number}
            </span>
          )}
        </div>

        {/* Host-only Budget Fit Meter */}
        {!isVendor && effectiveStatus === 'PENDING' && budgetFitContext && (
          <QuotationBudgetFitMeter
            amount={grandTotal}
            context={budgetFitContext}
            variant="card"
          />
        )}

        {/* Collapsible Breakdown & Terms */}
        <div className="rounded-xl border border-black/10 bg-white/85 overflow-hidden">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="w-full px-3 py-2 flex items-center justify-between text-xs font-semibold text-[#762D46] hover:bg-[#FAF0F4]/70 transition-colors cursor-pointer"
          >
            <span>{expanded ? 'Hide Itemized Breakdown & Terms' : 'View Itemized Breakdown & Terms'}</span>
            {expanded ? (
              <ChevronUp className="w-4 h-4 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 shrink-0" />
            )}
          </button>

          {expanded && (
            <div className="px-3 pb-3 pt-2 border-t border-black/5 space-y-3 text-xs">
              {/* Itemized Table */}
              {details.items && details.items.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#EFE3E7] text-[10px] uppercase tracking-wider text-[#75666D]">
                        <th className="py-1 pr-2 font-semibold">Item</th>
                        <th className="py-1 px-1.5 font-semibold text-right">Qty</th>
                        <th className="py-1 pl-2 font-semibold text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F6EEF1]">
                      {details.items.map((item, idx) => (
                        <tr key={`${item.name}-${idx}`}>
                          <td className="py-1.5 pr-2 text-[#30232A] font-medium">
                            <div>{item.name}</div>
                            <div className="text-[10px] text-[#75666D]">
                              {formatINR(item.rate)} / {item.unit}
                            </div>
                          </td>
                          <td className="py-1.5 px-1.5 text-right text-[#594951] tabular-nums align-top">
                            {item.qty}
                          </td>
                          <td className="py-1.5 pl-2 text-right font-semibold text-[#30232A] tabular-nums align-top">
                            {formatINR(item.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Totals Summary */}
              <div className="rounded-lg bg-[#FAF4F6] px-2.5 py-2 space-y-1 text-[11px]">
                <div className="flex justify-between text-[#594951]">
                  <span>Subtotal</span>
                  <span className="font-semibold tabular-nums">{formatINR(details.subtotal)}</span>
                </div>
                {details.discount_amount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>
                      Discount{' '}
                      {details.discount_type === 'percent' ? `(${details.discount_value}%)` : '(Flat)'}
                    </span>
                    <span className="font-semibold tabular-nums">
                      −{formatINR(details.discount_amount)}
                    </span>
                  </div>
                )}
                {details.discount_amount > 0 && gstRate > 0 && (
                  <div className="flex justify-between text-[#594951] pt-1 border-t border-[#ECE0E5]">
                    <span>Taxable Value</span>
                    <span className="font-semibold tabular-nums">{formatINR(taxableValue)}</span>
                  </div>
                )}
                {gstRate > 0 && gstType === 'cgst_sgst' && (
                  <>
                    {cgstRate > 0 && (
                      <div className="flex justify-between text-[#594951]">
                        <span>CGST ({fmtRate(cgstRate)}%)</span>
                        <span className="font-semibold tabular-nums">{formatINR(cgstAmount)}</span>
                      </div>
                    )}
                    {sgstRate > 0 && (
                      <div className="flex justify-between text-[#594951]">
                        <span>SGST ({fmtRate(sgstRate)}%)</span>
                        <span className="font-semibold tabular-nums">{formatINR(sgstAmount)}</span>
                      </div>
                    )}
                  </>
                )}
                {gstRate > 0 && gstType === 'igst' && (
                  <div className="flex justify-between text-[#594951]">
                    <span>IGST ({fmtRate(igstRate)}%)</span>
                    <span className="font-semibold tabular-nums">{formatINR(igstAmount)}</span>
                  </div>
                )}
                {creditAmount > 0 && (
                  <div className="flex justify-between text-indigo-700 pt-1 border-t border-[#ECE0E5]">
                    <span>Credit Deduction</span>
                    <span className="font-semibold tabular-nums">−{formatINR(creditAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between pt-1 border-t border-[#E4D4DA] font-bold text-[#30232A]">
                  <span>{gstRate > 0 || creditAmount > 0 ? 'Net Payable Total' : 'Total Quotation'}</span>
                  <span className="text-[#762D46] tabular-nums">{formatINR(grandTotal)}</span>
                </div>
              </div>

              {/* Payment, Delivery & Cancellation Terms */}
              <div className="space-y-1.5 text-[11px] text-[#594951]">
                <div className="flex items-start gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-[#A84A63] shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-[#30232A]">Payment: </span>
                    <span>{details.payment_terms}</span>
                    <span className="block text-[10px] text-[#75666D]">
                      Advance {formatINR(details.advance_amount)} • Balance{' '}
                      {formatINR(details.balance_amount)}
                    </span>
                  </div>
                </div>

                {details.delivery_timeline && (
                  <div className="flex items-start gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#A84A63] shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold text-[#30232A]">Setup &amp; Delivery: </span>
                      <span>{details.delivery_timeline}</span>
                    </div>
                  </div>
                )}

                {details.cancellation_policy && (
                  <div className="flex items-start gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#A84A63] shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold text-[#30232A]">Cancellation: </span>
                      <span>{details.cancellation_policy}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Inclusions & Exclusions */}
              {(details.inclusions?.length > 0 || details.exclusions?.length > 0) && (
                <div className="space-y-2 pt-1 border-t border-black/5">
                  {details.inclusions?.length > 0 && (
                    <div className="space-y-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                        Included
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {details.inclusions.map((inc) => (
                          <span
                            key={inc}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200"
                          >
                            <Check className="w-2.5 h-2.5 shrink-0" />
                            <span>{inc}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {details.exclusions?.length > 0 && (
                    <div className="space-y-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-rose-700">
                        Excluded
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {details.exclusions.map((exc) => (
                          <span
                            key={exc}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-rose-50 text-rose-800 border border-rose-200"
                          >
                            <X className="w-2.5 h-2.5 shrink-0" />
                            <span>{exc}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Notes */}
              {details.notes && (
                <div className="pt-1 border-t border-black/5">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-[#75666D] mb-0.5">
                    Additional Notes
                  </span>
                  <p className="text-[11px] text-[#594951] leading-relaxed whitespace-pre-line break-words">
                    {details.notes}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Respond Actions (Pending Offer from Counterparty) */}
        {canRespond && (
          <div className="space-y-2 pt-0.5">
            {isVendor && !isMine && gstRate === 0 && onCounterAddGst && (
              <button
                type="button"
                disabled={isMutating}
                onClick={onCounterAddGst}
                className="quotation-cta-glossy w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-white text-xs font-bold shadow-sm cursor-pointer disabled:opacity-50"
              >
                <BadgeIndianRupee className="w-3.5 h-3.5 shrink-0" />
                <span>+ Add GST &amp; Send Counter-Quote</span>
              </button>
            )}
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="primary"
                disabled={isMutating}
                onClick={onAccept}
                className="flex-1"
              >
                <Check className="w-3.5 h-3.5 mr-1" />
                <span>Accept</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isMutating}
                onClick={onDecline}
                className="flex-1"
              >
                <X className="w-3.5 h-3.5 mr-1" />
                <span>Decline</span>
              </Button>
            </div>
          </div>
        )}

        {/* Accepted State + Revise / Cancel */}
        {effectiveStatus === 'ACCEPTED' && (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800 bg-emerald-100/80 px-2.5 py-1.5 rounded-lg">
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>Accepted • Reflected in Event Budget</span>
            </div>

            {canModifyAccepted && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isMutating}
                  onClick={onProposeRevised}
                  className="flex-1 text-[11px] py-1.5"
                >
                  <BadgeIndianRupee className="w-3 h-3 mr-1" />
                  <span>Propose Revised Quote</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isMutating}
                  onClick={onCancelAgreement}
                  className="text-[11px] py-1.5 border-rose-200 text-rose-700 hover:bg-rose-50"
                >
                  <X className="w-3 h-3 mr-1" />
                  <span>Cancel Agreement</span>
                </Button>
              </div>
            )}
          </div>
        )}

        {effectiveStatus === 'CANCELLED' && (
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-rose-800 bg-rose-100/80 px-2.5 py-1.5 rounded-lg">
            <X className="w-3.5 h-3.5 shrink-0" />
            <span>Agreement Cancelled • Budget Released</span>
          </div>
        )}

        {effectiveStatus === 'SUPERSEDED' && (
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-stone-600 bg-stone-200/70 px-2.5 py-1.5 rounded-lg">
            <span>Replaced by a newer accepted quotation</span>
          </div>
        )}

        {/* Timestamp & Ticks */}
        <div className="flex items-center justify-end gap-1.5 text-[11px] text-[#75666D] pt-0.5">
          <span>{formattedTime}</span>
          {isMine && statusTick}
        </div>
      </div>
    </div>
  );
}
