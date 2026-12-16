// Razorpay Checkout Integration for Advocate Desk
// Fixed ₹10 (1000 paise) Pay-Per-Document Downloads

export interface RazorpaySuccessResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

export interface RazorpayFailedResponse {
  error?: {
    code?: string;
    description?: string;
    source?: string;
    step?: string;
    reason?: string;
  };
}

interface RazorpayInstance {
  on: (event: 'payment.failed', callback: (response: RazorpayFailedResponse) => void) => void;
  open: () => void;
}

interface RazorpayConstructor {
  new (options: Record<string, unknown>): RazorpayInstance;
}

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

export function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') return resolve(false);
    if (window.Razorpay) return resolve(true);

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => {
      console.error('Failed to load Razorpay SDK');
      resolve(false);
    };
    document.body.appendChild(script);
  });
}

export interface PaymentOptions {
  keyId: string;
  orderId: string;
  amount: number; // in paise, 1000 = ₹10
  currency?: string;
  documentId: string;
  documentName: string;
  advocateName?: string;
  advocateEmail?: string;
  advocatePhone?: string;
  onSuccess: (paymentResult: {
    razorpay_payment_id: string;
    razorpay_order_id: string;
    razorpay_signature: string;
  }) => void;
  onDismiss?: () => void;
  onError?: (err: unknown) => void;
}

export async function openRazorpayCheckout(opts: PaymentOptions): Promise<void> {
  const loaded = await loadRazorpayScript();
  if (!loaded || !window.Razorpay) {
    throw new Error('Razorpay payment gateway failed to load. Please check your internet connection.');
  }

  const razorpay = new window.Razorpay({
    key: opts.keyId,
    amount: opts.amount || 1000,
    currency: opts.currency || 'INR',
    name: 'Advocate Desk',
    description: `Download Legal Document: ${opts.documentName}`,
    order_id: opts.orderId,
    prefill: {
      name: opts.advocateName || '',
      email: opts.advocateEmail || '',
      contact: opts.advocatePhone || '',
    },
    notes: {
      documentId: opts.documentId,
      documentName: opts.documentName,
      service: 'Advocate Desk Document Download (DOCX + PDF)',
    },
    theme: {
      color: '#C5A15B',
      backdrop_color: 'rgba(0,0,0,0.85)',
    },
    modal: {
      ondismiss: () => {
        if (opts.onDismiss) opts.onDismiss();
      },
    },
    handler: (response: Partial<RazorpaySuccessResponse>) => {
      if (
        response.razorpay_payment_id &&
        response.razorpay_order_id &&
        response.razorpay_signature
      ) {
        opts.onSuccess({
          razorpay_payment_id: response.razorpay_payment_id,
          razorpay_order_id: response.razorpay_order_id,
          razorpay_signature: response.razorpay_signature,
        });
      } else {
        if (opts.onError) {
          opts.onError(new Error('Incomplete payment response received from Razorpay'));
        }
      }
    },
  });

  razorpay.on('payment.failed', (response: RazorpayFailedResponse) => {
    if (opts.onError) {
      opts.onError(response.error || new Error('Payment failed or was cancelled'));
    }
  });

  razorpay.open();
}
