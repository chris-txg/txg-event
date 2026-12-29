'use client';

import React, { useId, useState } from 'react';
import { CreditCard, ShieldCheck, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import { BFF_ENDPOINTS } from '@/config/endpoints';
import { bffFetch } from '@/lib/api/bff-client';
import { loadRazorpayCheckout } from '@/lib/payments/razorpay-checkout';
import { formatPricingAmount } from '@/features/pricing/useDashboardPricing';

interface CreditOrderResponse {
  id: string;
  order_id: string;
  key_id: string;
  amount_paise: number;
  currency: string;
  credits_count: number;
  unit_price: string;
  total_price: string;
}

interface VerifyCreditOrderResponse {
  id: string;
  status: string;
  credits_count: number;
  credited_now: boolean;
  remaining_credits: number;
}

export interface HostEventCreditsModalProps {
  open: boolean;
  unitPrice: string;
  onClose: () => void;
  onSuccess: (remainingCredits: number, creditsAdded: number) => Promise<void> | void;
}

const CREDIT_PACK_OPTIONS = [1, 3, 5, 10] as const;

export function HostEventCreditsModal({
  open,
  unitPrice,
  onClose,
  onSuccess,
}: HostEventCreditsModalProps) {
  const titleId = useId();
  const descriptionId = useId();
  const [selectedCredits, setSelectedCredits] = useState<number>(1);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  if (!open) return null;

  const numericUnitPrice = Number(unitPrice) || 0;
  const totalAmount = numericUnitPrice * selectedCredits;

  const extractError = (error: unknown, fallback: string): string => {
    if (error && typeof error === 'object' && 'detail' in error) {
      return String((error as { detail: unknown }).detail);
    }
    return fallback;
  };

  const handlePayWithRazorpay = async () => {
    setErrorMessage(null);
    setInfoMessage(null);
    setIsProcessing(true);

    try {
      const orderRes = await bffFetch<CreditOrderResponse>(BFF_ENDPOINTS.HOST_EVENT_CREDIT_ORDERS, {
        method: 'POST',
        body: JSON.stringify({ credits_count: selectedCredits }),
      });

      if (!orderRes.ok || !orderRes.data) {
        setErrorMessage(
          extractError(orderRes.error, 'Unable to start payment checkout. Please try again.')
        );
        setIsProcessing(false);
        return;
      }

      const order = orderRes.data;
      const Razorpay = await loadRazorpayCheckout();
      const razorpay = new Razorpay({
        key: order.key_id,
        amount: order.amount_paise,
        currency: order.currency || 'INR',
        name: 'Event Manager',
        description: `${order.credits_count} Event ${order.credits_count === 1 ? 'Credit' : 'Credits'}`,
        order_id: order.order_id,
        theme: { color: '#762D46' },
        handler: async (response) => {
          try {
            const verifyRes = await bffFetch<VerifyCreditOrderResponse>(
              BFF_ENDPOINTS.HOST_EVENT_CREDIT_ORDER_VERIFY(order.id),
              {
                method: 'POST',
                body: JSON.stringify({
                  razorpay_order_id: response.razorpay_order_id,
                  razorpay_payment_id: response.razorpay_payment_id,
                  razorpay_signature: response.razorpay_signature,
                }),
              }
            );

            if (!verifyRes.ok || !verifyRes.data) {
              setErrorMessage(
                extractError(verifyRes.error, 'Payment verification failed on the server.')
              );
              setIsProcessing(false);
              return;
            }

            await onSuccess(verifyRes.data.remaining_credits, verifyRes.data.credits_count);
          } catch (err) {
            setErrorMessage(
              err instanceof Error ? err.message : 'Payment verification failed on the server.'
            );
          } finally {
            setIsProcessing(false);
          }
        },
        modal: {
          ondismiss: () => {
            setIsProcessing(false);
            setInfoMessage('Payment was cancelled. No credits were added.');
          },
        },
      });

      razorpay.open();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to initialize Razorpay checkout.'
      );
      setIsProcessing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
    >
      <div className="w-full max-w-md rounded-2xl border border-[#E9DDE1] bg-white p-6 text-[#30232A] shadow-xl space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id={titleId} className="text-lg font-bold">
              Event checkout
            </h2>
            <p id={descriptionId} className="mt-1 text-sm text-[#75666D]">
              You’ve used your free event credits. Purchase event credits via Razorpay to create
              your next event.
            </p>
          </div>
          <button
            type="button"
            disabled={isProcessing}
            onClick={onClose}
            aria-label="Close checkout"
            className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700 cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#30232A]">Select event credits to add</p>
          <div className="grid grid-cols-4 gap-2">
            {CREDIT_PACK_OPTIONS.map((count) => {
              const isSelected = selectedCredits === count;
              return (
                <button
                  key={count}
                  type="button"
                  disabled={isProcessing}
                  onClick={() => {
                    setSelectedCredits(count);
                    setErrorMessage(null);
                  }}
                  className={`rounded-xl border px-3 py-2 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 ${
                    isSelected
                      ? 'border-[#762D46] bg-[#762D46] text-white shadow-xs'
                      : 'border-[#E9DDE1] bg-[#FBF7F8] text-[#30232A] hover:border-[#762D46]/50'
                  }`}
                >
                  {count} {count === 1 ? 'Credit' : 'Credits'}
                </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl bg-[#F8EFF2] px-4 py-3 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[#75666D]">
            <span>Price per event credit</span>
            <span>{formatPricingAmount(unitPrice)}</span>
          </div>
          <div className="flex items-center justify-between border-t border-[#E9DDE1] pt-1.5">
            <span className="text-sm font-medium">Total payable ({selectedCredits})</span>
            <strong className="text-lg text-[#421827]">
              {formatPricingAmount(totalAmount.toFixed(2))}
            </strong>
          </div>
        </div>

        {errorMessage && <Alert variant="error">{errorMessage}</Alert>}
        {infoMessage && <Alert variant="info">{infoMessage}</Alert>}

        <div className="flex items-center gap-2 text-[11px] text-[#75666D]">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Secured by Razorpay. Credits are added instantly after payment verification.</span>
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button type="button" variant="outline" disabled={isProcessing} onClick={onClose}>
            Back to event
          </Button>
          <Button
            type="button"
            variant="primary"
            isLoading={isProcessing}
            disabled={isProcessing || totalAmount <= 0}
            onClick={handlePayWithRazorpay}
          >
            <CreditCard className="w-4 h-4 mr-1.5" />
            <span>Continue to Payment</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
