'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { QuotationBudgetExceededError } from '@/features/vendors/types/vendor.types';

export function isBudgetExceededPayload(err: unknown): err is QuotationBudgetExceededError {
  return Boolean(
    err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as { code?: unknown }).code === 'BUDGET_EXCEEDED'
  );
}

export interface OverBudgetQuotationModalProps {
  open: boolean;
  error: QuotationBudgetExceededError | null;
  mode: 'accept' | 'send' | 'save';
  currency?: string;
  isIncreasing?: boolean;
  isDeclining?: boolean;
  onIncreaseAndProceed: (newBudget: number) => void;
  onDecline?: () => void;
  onCancel: () => void;
}

export function OverBudgetQuotationModal({
  open,
  error,
  mode,
  currency,
  isIncreasing = false,
  isDeclining = false,
  onIncreaseAndProceed,
  onDecline,
  onCancel,
}: OverBudgetQuotationModalProps) {
  const [newBudgetInput, setNewBudgetInput] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);

  useEffect(() => {
    if (open && error) {
      setInputError(null);
      setNewBudgetInput(
        error.minimum_required_budget !== undefined
          ? String(Math.ceil(error.minimum_required_budget))
          : ''
      );
    }
  }, [open, error]);

  if (!open || !error) return null;

  const isBusy = isIncreasing || isDeclining;
  const currencyPrefix = currency && currency.toUpperCase() !== 'INR' ? `${currency} ` : '₹';
  const currencyLabel = currency ? currency.toUpperCase() : 'INR';
  const formatAmount = (val: number) =>
    `${currencyPrefix}${val.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

  const title =
    mode === 'save' ? 'Budget Exceeds Event Limit' : 'Quotation Exceeds Event Budget';
  const itemLabel = mode === 'save' ? 'Entered Agreed Budget' : 'This Quotation';
  const proceedLabel =
    mode === 'accept'
      ? 'Increase Budget & Accept'
      : mode === 'send'
        ? 'Increase Budget & Send'
        : 'Increase Budget & Save';

  const handleIncreaseClick = () => {
    const parsed = Number(newBudgetInput);
    const minRequired = error.minimum_required_budget ?? 0;
    if (!newBudgetInput.trim() || Number.isNaN(parsed) || parsed < minRequired) {
      setInputError(
        `Enter at least ${formatAmount(minRequired)} to cover this ${mode === 'save' ? 'budget' : 'quotation'}.`
      );
      return;
    }
    setInputError(null);
    onIncreaseAndProceed(parsed);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="budget-exceeded-title"
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fadeIn"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isBusy) {
          onCancel();
        }
      }}
    >
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#E9DDE1] space-y-4 text-left">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border bg-amber-50 border-amber-200 text-amber-700">
              <AlertTriangle className="w-4 h-4" />
            </span>
            <h3 id="budget-exceeded-title" className="text-base font-bold text-[#30232A]">
              {title}
            </h3>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onCancel}
            aria-label="Close budget warning dialog"
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs sm:text-sm text-[#594951] leading-relaxed">{error.detail}</p>

        {error.can_increase_budget && (
          <>
            <div className="rounded-xl bg-[#FBF7F8] border border-[#E9DDE1] p-3.5 space-y-1.5 text-xs">
              {error.target_budget !== undefined && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#75666D]">Current Event Budget</span>
                  <span className="font-bold text-[#30232A]">
                    {formatAmount(error.target_budget)}
                  </span>
                </div>
              )}
              {(error.other_allocated_budget ?? 0) > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#75666D]">Allocated to Other Vendors</span>
                  <span className="font-semibold text-[#30232A]">
                    {formatAmount(error.other_allocated_budget ?? 0)}
                  </span>
                </div>
              )}
              {(error.other_allocated_budget ?? 0) > 0 &&
                error.remaining_budget !== undefined && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#75666D]">Remaining Budget</span>
                    <span className="font-semibold text-[#30232A]">
                      {formatAmount(error.remaining_budget)}
                    </span>
                  </div>
                )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#75666D]">{itemLabel}</span>
                <span className="font-bold text-[#762D46]">
                  {formatAmount(error.quotation_amount)}
                </span>
              </div>
              {error.shortfall !== undefined && (
                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#E9DDE1]">
                  <span className="font-semibold text-rose-700">Exceeds Budget By</span>
                  <span className="font-extrabold text-rose-700">
                    +{formatAmount(error.shortfall)}
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="increase-event-budget-input"
                className="block text-xs font-semibold text-[#30232A]"
              >
                Increase Event Budget To ({currencyLabel})
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-[#762D46]">
                  {currencyPrefix.trim()}
                </span>
                <input
                  id="increase-event-budget-input"
                  type="number"
                  min={error.minimum_required_budget ?? 1}
                  step="1"
                  value={newBudgetInput}
                  onChange={(e) => {
                    setNewBudgetInput(e.target.value);
                    setInputError(null);
                  }}
                  className="w-full pl-9 pr-3 py-2 text-sm font-semibold rounded-xl border border-[#E9DDE1] bg-[#FBF7F8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#762D46]/25"
                />
              </div>
              {error.minimum_required_budget !== undefined && (
                <p className="text-[11px] text-[#75666D]">
                  Minimum required: {formatAmount(error.minimum_required_budget)}
                </p>
              )}
              {inputError && <p className="text-xs text-rose-600 font-medium">{inputError}</p>}
            </div>
          </>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-stone-100">
          <Button type="button" variant="outline" size="sm" disabled={isBusy} onClick={onCancel}>
            Cancel
          </Button>

          {onDecline && (
            <Button
              type="button"
              variant="danger"
              size="sm"
              isLoading={isDeclining}
              disabled={isBusy}
              onClick={onDecline}
            >
              Decline Quotation
            </Button>
          )}

          {error.can_increase_budget && (
            <Button
              type="button"
              variant="primary"
              size="sm"
              isLoading={isIncreasing}
              disabled={isBusy}
              onClick={handleIncreaseClick}
            >
              {proceedLabel}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
