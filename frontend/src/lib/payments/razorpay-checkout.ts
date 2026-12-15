import { EXTERNAL_SCRIPTS } from '@/config/endpoints';

export interface RazorpayPaymentResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayCheckoutOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  handler: (response: RazorpayPaymentResponse) => void;
  modal?: { ondismiss?: () => void };
  theme?: { color?: string };
  prefill?: { name?: string; email?: string };
}

interface RazorpayInstance {
  open: () => void;
  close?: () => void;
}

type RazorpayConstructor = new (options: RazorpayCheckoutOptions) => RazorpayInstance;

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

let loadingCheckout: Promise<RazorpayConstructor> | undefined;

export function loadRazorpayCheckout(): Promise<RazorpayConstructor> {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);

  loadingCheckout ??= new Promise<RazorpayConstructor>((resolve, reject) => {
    const script = document.createElement('script');
    function fail() {
      script.remove();
      reject(new Error('Unable to load Razorpay Checkout. Please try again.'));
    }

    script.src = EXTERNAL_SCRIPTS.RAZORPAY_CHECKOUT;
    script.async = true;
    script.onload = () => window.Razorpay ? resolve(window.Razorpay) : fail();
    script.onerror = fail;
    document.head.appendChild(script);
  }).catch(error => {
    loadingCheckout = undefined;
    throw error;
  });

  return loadingCheckout;
}
