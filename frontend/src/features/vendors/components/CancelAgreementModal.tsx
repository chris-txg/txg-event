'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';

const QUICK_REASONS = [
  'Scope changed',
  'Budget revised',
  'Schedule conflict',
  'Found another option',
  'Partner unavailable',
];

export interface CancelAgreementModalProps {
  open: boolean;
  amount: number;
  partnerName?: string;
  currency?: string;
  isLoading?: boolean;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
}

export function CancelAgreementModal({
  open,
  amount,
  partnerName,
  currency,
  isLoading = false,
  onConfirm,
  onCancel,
}: CancelAgreementModalProps) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setReason('');
      setError(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isLoading) onCancel();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, isLoading, onCancel]);

  if (!open) return null;

  const prefix = currency && currency.toUpperCase() !== 'INR' ? `${currency} ` : '₹';
  const formattedAmount = `${prefix}${Number(amount).toLocaleString('en-IN', {
    maximumFractionDigits: 2,
  })}`;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = reason.trim();
    if (!cleaned) {
      setError('Please select or enter a short reason before cancelling.');
      return;
    }
    setError(null);
    onConfirm(cleaned);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cancel-agreement-title"
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fadeIn"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isLoading) onCancel();
      }}
    >
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#E9DDE1] space-y-4 text-left">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border bg-rose-50 border-rose-200 text-rose-700">
              <AlertTriangle className="w-4 h-4" />
            </span>
            <div>
              <h3 id="cancel-agreement-title" className="text-base font-bold text-[#30232A]">
                Cancel Agreed Quotation?
              </h3>
              {partnerName && (
                <p className="text-xs text-[#75666D]">{partnerName}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            disabled={isLoading}
            onClick={onCancel}
            aria-label="Close cancel agreement dialog"
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="rounded-xl bg-rose-50/70 border border-rose-200/80 px-3.5 py-2.5 text-xs text-rose-950 space-y-1">
          <p className="font-semibold">
            Agreed Amount: <span className="font-extrabold">{formattedAmount}</span>
          </p>
          <p className="text-rose-900/85 leading-relaxed">
            Cancelling will notify the other party, release {formattedAmount} from the event budget
            bar, move the vendor back to <strong>In Negotiation</strong>, and log your reason in
            chat.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-[#30232A]">
              Quick reasons
            </span>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_REASONS.map((chip) => {
                const active = reason.trim().toLowerCase() === chip.toLowerCase();
                return (
                  <button
                    key={chip}
                    type="button"
                    disabled={isLoading}
                    onClick={() => {
                      setReason(chip);
                      setError(null);
                    }}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#762D46] text-white border-[#762D46]'
                        : 'bg-[#FBF7F8] text-[#594951] border-[#E9DDE1] hover:bg-[#F4E5EA]'
                    }`}
                  >
                    {chip}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="cancel-agreement-reason"
              className="block text-xs font-semibold text-[#30232A]"
            >
              Reason for cancellation *
            </label>
            <textarea
              id="cancel-agreement-reason"
              rows={3}
              maxLength={500}
              disabled={isLoading}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setError(null);
              }}
              placeholder="Briefly explain why this agreed quotation is being cancelled..."
              className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-[#E9DDE1] bg-[#FBF7F8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#762D46]/25"
            />
            {error && <p className="text-xs text-rose-600 font-medium">{error}</p>}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-100">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isLoading}
              onClick={onCancel}
            >
              Keep Agreement
            </Button>
            <Button
              type="submit"
              variant="danger"
              size="sm"
              isLoading={isLoading}
              disabled={isLoading || !reason.trim()}
            >
              Yes, Cancel Agreement
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
