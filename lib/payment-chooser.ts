"use client";

export type PaymentProvider = "razorpay" | "payu";

const LABELS: Record<PaymentProvider, { name: string; hint: string }> = {
  razorpay: { name: "Pay with Razorpay", hint: "UPI, Cards, Netbanking, Wallets" },
  payu: { name: "Pay with PayU", hint: "UPI, Cards, Netbanking" },
};

/** Providers enabled via NEXT_PUBLIC_PAYMENT_PROVIDERS, e.g. "razorpay,payu". */
export function enabledProviders(): PaymentProvider[] {
  const raw = process.env.NEXT_PUBLIC_PAYMENT_PROVIDERS || "razorpay";
  const list = raw
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter((item): item is PaymentProvider => item === "razorpay" || item === "payu");
  return list.length ? Array.from(new Set(list)) : ["razorpay"];
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = "") {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function overlay() {
  const root = el("div", "fixed inset-0 flex items-center justify-center bg-black/60 p-4");
  root.style.zIndex = "2147483000";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  return root;
}

/** Asks the customer which payment option to use. Resolves null if they close it. */
export function chooseProvider(providers: PaymentProvider[]): Promise<PaymentProvider | null> {
  return new Promise((resolve) => {
    const root = overlay();
    const card = el("div", "w-full max-w-sm rounded-2xl border bg-background p-5 text-foreground shadow-2xl");
    card.append(
      el("h2", "text-lg font-semibold", "Choose how to pay"),
      el("p", "mt-1 text-sm text-muted-foreground", "Pick any ONE option below. If one does not work, simply try the other."),
      el("p", "text-sm text-muted-foreground", "कोई एक चुनें। एक न चले तो दूसरा चुनें।")
    );

    const close = (value: PaymentProvider | null) => {
      document.removeEventListener("keydown", onKey);
      root.remove();
      resolve(value);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close(null);
    };
    document.addEventListener("keydown", onKey);

    const list = el("div", "mt-4 space-y-2");
    providers.forEach((provider) => {
      const button = el(
        "button",
        "w-full rounded-xl border bg-card px-4 py-3 text-left transition hover:border-primary hover:bg-accent focus:outline-none focus:ring-2 focus:ring-primary"
      );
      button.type = "button";
      button.append(el("span", "block text-sm font-semibold", LABELS[provider].name), el("span", "block text-xs text-muted-foreground", LABELS[provider].hint));
      button.onclick = () => close(provider);
      list.append(button);
    });

    const tip = el("div", "mt-4 rounded-xl bg-muted p-3 text-xs leading-5 text-muted-foreground");
    tip.append(
      el("p", "font-medium text-foreground", "Paying by UPI (Paytm, PhonePe, Google Pay)?"),
      el("p", "", "If your UPI app does not open or the payment fails, that is okay. Go back and choose the other option here. If money was deducted, the bank usually returns it automatically in a few days."),
      el("p", "mt-1", "UPI app na khule ya payment fail ho jaye to ghabrayein nahi, dusra option chun kar dobara try karein.")
    );

    const cancel = el("button", "mt-3 w-full rounded-xl py-2 text-sm text-muted-foreground hover:text-foreground", "Cancel");
    cancel.type = "button";
    cancel.onclick = () => close(null);

    card.append(list, tip, cancel);
    root.append(card);
    root.addEventListener("click", (event) => {
      if (event.target === root) close(null);
    });
    document.body.append(root);
    (list.firstElementChild as HTMLElement | null)?.focus();
  });
}

/** Asks for a 10-digit mobile number (PayU requires one). Resolves null if they close it. */
export function askPhoneNumber(): Promise<string | null> {
  return new Promise((resolve) => {
    const root = overlay();
    const card = el("div", "w-full max-w-sm rounded-2xl border bg-background p-5 text-foreground shadow-2xl");
    const input = el("input", "mt-4 w-full rounded-xl border bg-card px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary");
    input.type = "tel";
    input.inputMode = "numeric";
    input.maxLength = 14;
    input.placeholder = "10-digit mobile number";
    input.autocomplete = "tel-national";
    const error = el("p", "mt-2 hidden text-xs text-red-600", "Please enter a valid 10-digit mobile number.");

    const close = (value: string | null) => {
      document.removeEventListener("keydown", onKey);
      root.remove();
      resolve(value);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close(null);
    };
    document.addEventListener("keydown", onKey);

    const submit = () => {
      const digits = input.value.replace(/\D/g, "").slice(-10);
      if (digits.length !== 10) {
        error.classList.remove("hidden");
        input.focus();
        return;
      }
      close(digits);
    };
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") submit();
    });

    const go = el("button", "mt-4 w-full rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground", "Continue to PayU");
    go.type = "button";
    go.onclick = submit;
    const cancel = el("button", "mt-2 w-full rounded-xl py-2 text-sm text-muted-foreground hover:text-foreground", "Cancel");
    cancel.type = "button";
    cancel.onclick = () => close(null);

    card.append(
      el("h2", "text-lg font-semibold", "Mobile number needed"),
      el("p", "mt-1 text-sm text-muted-foreground", "PayU needs your mobile number to start the payment."),
      el("p", "text-sm text-muted-foreground", "PayU se payment ke liye mobile number zaroori hai."),
      input,
      error,
      go,
      cancel
    );
    root.append(card);
    document.body.append(root);
    input.focus();
  });
}

function showNotice(title: string, message: string, tone: "ok" | "bad") {
  const root = overlay();
  const card = el("div", "w-full max-w-sm rounded-2xl border bg-background p-5 text-center text-foreground shadow-2xl");
  const heading = el("h2", `text-lg font-semibold ${tone === "ok" ? "text-emerald-600" : "text-red-600"}`, title);
  const body = el("p", "mt-2 text-sm text-muted-foreground", message);
  const button = el("button", "mt-4 w-full rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground", "OK");
  button.type = "button";
  button.onclick = () => root.remove();
  card.append(heading, body, button);
  root.append(card);
  document.body.append(root);
}

/** Shows the result when PayU sends the customer back with ?payment=... */
export function showPaymentResultFromUrl() {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  const result = url.searchParams.get("payment");
  if (!result) return;

  url.searchParams.delete("payment");
  url.searchParams.delete("message");
  window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);

  window.setTimeout(() => {
    if (result === "success") {
      showNotice("Payment successful", "Thank you! Your purchase is now available in your account.", "ok");
    } else if (result === "cancelled") {
      showNotice("Payment cancelled", "No money was taken. You can try again anytime.", "bad");
    } else {
      showNotice(
        "Payment did not go through",
        "Please try again and choose the other payment option. If money was deducted, the bank usually returns it automatically in a few days.",
        "bad"
      );
    }
  }, 300);
}
