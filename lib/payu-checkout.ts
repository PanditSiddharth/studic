"use client";

import { askPhoneNumber } from "@/lib/payment-chooser";

type PayUOrder = {
  action: string;
  fields: Record<string, string>;
};

// Only one PayU checkout may start at a time (guards against double clicks).
// It stays set once the form is submitted because the page navigates away.
let inFlight = false;

// If the customer comes back with the browser Back button, the page can be restored
// from the back/forward cache with this flag still set, so reset it then.
if (typeof window !== "undefined") {
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) inFlight = false;
  });
}

/**
 * PayU hosted checkout is a full-page redirect: we POST a form to PayU, the
 * customer pays there, and PayU sends them to /api/payu/callback which verifies
 * the payment and redirects back to `returnPath` with ?payment=success|failed|...
 * The returned promise never resolves because the page navigates away.
 * If the customer has no saved mobile number, we ask for one first (PayU needs it).
 * A second call while one is already running returns false right away.
 */
export async function openPayUCheckout(itemType: "product" | "course", itemId: string): Promise<boolean> {
  if (inFlight) return false;
  inFlight = true;

  let submitted = false;
  try {
    const returnPath = `${window.location.pathname}${window.location.search.replace(/[?&]payment=[^&]*/g, "").replace(/[?&]message=[^&]*/g, "")}`;

    const create = async (phone?: string) => {
      const response = await fetch("/api/payu/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemType, itemId, returnPath, phone }),
      });
      const data: PayUOrder & { error?: string; code?: string } = await response.json().catch(() => ({} as never));
      return { response, data };
    };

    let { response, data: order } = await create();

    if (!response.ok && order.code === "PHONE_REQUIRED") {
      const phone = await askPhoneNumber();
      if (!phone) return false; // customer closed the popup
      ({ response, data: order } = await create(phone));
    }
    if (!response.ok) throw new Error(order.error || "Could not start checkout");

    const form = document.createElement("form");
    form.method = "POST";
    form.action = order.action;
    form.style.display = "none";
    Object.entries(order.fields).forEach(([name, value]) => {
      const input = document.createElement("input");
      input.type = "hidden";
      input.name = name;
      input.value = value;
      form.appendChild(input);
    });
    document.body.appendChild(form);
    submitted = true;
    form.submit();

    return new Promise<boolean>(() => {});
  } finally {
    // On cancel or error the customer must be able to try again.
    if (!submitted) inFlight = false;
  }
}
