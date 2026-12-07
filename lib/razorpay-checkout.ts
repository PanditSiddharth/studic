"use client";

import { openPayUCheckout } from "@/lib/payu-checkout";
import { chooseProvider, enabledProviders, showPaymentResultFromUrl } from "@/lib/payment-chooser";

type CheckoutResponse = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

type CheckoutPrefill = {
  name?: string;
  email?: string;
  contact?: string;
};

type RazorpayOptions = {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill?: CheckoutPrefill;
  handler: (response: CheckoutResponse) => void;
  modal: { ondismiss: () => void };
  hidden?: {
    contact?: boolean;
  };
};

type RazorpayInstance = {
  open: () => void;
  on: (event: "payment.failed", callback: (response: { error?: { description?: string } }) => void) => void;
};

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => RazorpayInstance;
  }
}

// When PayU sends the customer back (?payment=success|failed|cancelled), tell them what happened.
if (typeof window !== "undefined") showPaymentResultFromUrl();

let scriptPromise: Promise<void> | null = null;

async function loadRazorpayScript() {
  if (window.Razorpay) return;
  if (!scriptPromise) {
    scriptPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("Could not load Razorpay checkout"));
      document.body.appendChild(script);
    }).catch((error: unknown) => {
      scriptPromise = null;
      throw error;
    });
  }
  await scriptPromise;
  if (!window.Razorpay) throw new Error("Razorpay checkout did not initialize");
}

/**
 * Entry point used by the product/course pages. If more than one provider is
 * enabled (NEXT_PUBLIC_PAYMENT_PROVIDERS="razorpay,payu") the customer picks one.
 * Resolves true when paid, false when the customer cancelled.
 */
export async function openRazorpayCheckout(itemType: "product" | "course", itemId: string) {
  const providers = enabledProviders();
  const provider = providers.length === 1 ? providers[0] : await chooseProvider(providers);
  if (!provider) return false;

  if (provider === "payu") return openPayUCheckout(itemType, itemId);
  return runRazorpay(itemType, itemId);
}

async function runRazorpay(itemType: "product" | "course", itemId: string) {
  const key = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
  if (!key) throw new Error("Razorpay checkout is not configured");

  const orderResponse = await fetch("/api/create-order", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ itemType, itemId }),
  });
  const order = await orderResponse.json();
  if (!orderResponse.ok) {
    throw new Error(order.error || "Could not start checkout");
  }
  await loadRazorpayScript();
  const Razorpay = window.Razorpay;
  if (!Razorpay) throw new Error("Razorpay checkout did not initialize");

  return new Promise<boolean>((resolve, reject) => {
    let settled = false;
    const finish = (paid: boolean) => {
      if (settled) return;
      settled = true;
      resolve(paid);
    };
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };

    const checkout = new Razorpay({
      key,
      amount: order.amount,
      currency: order.currency,
      name: "Studic",
      description: "Secure payment",
      order_id: order.order_id,
      prefill: order.prefill,
      hidden: {
        contact: true,
      },

      handler: async (payment) => {
        try {
          const response = await fetch("/api/verify-payment", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payment),
          });
          const result = await response.json();
          if (!response.ok) throw new Error(result.error || "Payment verification failed");
          finish(true);
        } catch (error) {
          fail(error instanceof Error ? error : new Error("Payment verification failed"));
        }
      },
      modal: { ondismiss: () => finish(false) },
    });
    checkout.on("payment.failed", (response) => {
      const reason = response.error?.description || "Payment failed.";
      const hint = enabledProviders().includes("payu") ? " Please try again and choose the other payment option." : " Please try again.";
      fail(new Error(`${reason}${hint}`));
    });
    checkout.open();
  });
}
