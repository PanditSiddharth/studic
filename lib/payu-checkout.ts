"use client";

type PayUOrder = {
  action: string;
  fields: Record<string, string>;
};

/**
 * PayU hosted checkout is a full-page redirect: we POST a form to PayU, the
 * customer pays there, and PayU sends them to /api/payu/callback which verifies
 * the payment and redirects back to `returnPath` with ?payment=success|failed|...
 * The returned promise never resolves because the page navigates away.
 */
export async function openPayUCheckout(itemType: "product" | "course", itemId: string): Promise<boolean> {
  const returnPath = `${window.location.pathname}${window.location.search.replace(/[?&]payment=[^&]*/g, "").replace(/[?&]message=[^&]*/g, "")}`;

  const response = await fetch("/api/payu/create-order", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ itemType, itemId, returnPath }),
  });
  const order: PayUOrder & { error?: string } = await response.json();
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
  form.submit();

  return new Promise<boolean>(() => {});
}
