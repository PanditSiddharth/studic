import "server-only";
import { createHash, timingSafeEqual } from "crypto";

export type PayUConfig = {
  key: string;
  salt: string;
  paymentUrl: string;
  verifyUrl: string;
  isTest: boolean;
};

export function getPayUConfig(): PayUConfig {
  const key = process.env.PAYU_KEY?.trim();
  const salt = process.env.PAYU_SALT?.trim();
  if (!key || !salt) {
    throw new Error("PayU credentials are not configured (PAYU_KEY / PAYU_SALT)");
  }
  const env = (process.env.PAYU_ENV || "test").trim().toLowerCase();
  if (env !== "test" && env !== "live" && env !== "production") {
    throw new Error('PAYU_ENV must be "test" or "live"');
  }
  const isTest = env === "test";
  return {
    key,
    salt,
    isTest,
    paymentUrl: isTest ? "https://test.payu.in/_payment" : "https://secure.payu.in/_payment",
    verifyUrl: isTest
      ? "https://test.payu.in/merchant/postservice.php?form=2"
      : "https://info.payu.in/merchant/postservice.php?form=2",
  };
}

const sha512 = (value: string) => createHash("sha512").update(value).digest("hex");

type RequestHashInput = {
  txnid: string;
  amount: string;
  productinfo: string;
  firstname: string;
  email: string;
  udf1?: string;
  udf2?: string;
  udf3?: string;
  udf4?: string;
  udf5?: string;
};

/** sha512(key|txnid|amount|productinfo|firstname|email|udf1..udf5||||||salt) */
export function buildPayUHash(input: RequestHashInput) {
  const { key, salt } = getPayUConfig();
  return sha512(
    [
      key,
      input.txnid,
      input.amount,
      input.productinfo,
      input.firstname,
      input.email,
      input.udf1 || "",
      input.udf2 || "",
      input.udf3 || "",
      input.udf4 || "",
      input.udf5 || "",
      "", "", "", "", "",
      salt,
    ].join("|")
  );
}

function safeEqualHex(a: string, b: string) {
  if (!/^[a-f\d]{128}$/i.test(a) || !/^[a-f\d]{128}$/i.test(b)) return false;
  return timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
}

/**
 * Verifies the response hash PayU sends to surl/furl/webhook:
 * sha512([additionalCharges|]salt|status[|splitInfo]||||||udf5|udf4|udf3|udf2|udf1|email|firstname|productinfo|amount|txnid|key)
 * Several variants are tried because PayU's checkout flavours differ slightly.
 */
export function verifyPayUResponseHash(data: Record<string, string>) {
  const { key, salt } = getPayUConfig();
  const received = (data.hash || "").toLowerCase();
  if (!received) return false;

  const keys = Array.from(new Set([key, data.key].filter(Boolean))) as string[];
  const additional = data.additionalCharges || data.additional_charges || "";

  for (const merchantKey of keys) {
    const withUdf = [
      salt, data.status || "",
      "", "", "", "", "",
      data.udf5 || "", data.udf4 || "", data.udf3 || "", data.udf2 || "", data.udf1 || "",
      data.email || "", data.firstname || "", data.productinfo || "", data.amount || "", data.txnid || "", merchantKey,
    ];
    const withoutUdf = [
      salt, data.status || "",
      "", "", "", "", "", "", "", "", "", "",
      data.email || "", data.firstname || "", data.productinfo || "", data.amount || "", data.txnid || "", merchantKey,
    ];
    const candidates = [withUdf, withoutUdf];
    if (data.splitInfo) {
      candidates.push([salt, data.status || "", data.splitInfo, "", "", "", "", "", ...withUdf.slice(7)]);
    }
    for (const parts of candidates) {
      const variants = additional ? [[additional, ...parts], parts] : [parts];
      for (const variant of variants) {
        if (safeEqualHex(sha512(variant.join("|")), received)) return true;
      }
    }
  }
  return false;
}

export type PayUVerifyResult = {
  status: string;
  amount: string;
  paymentId: string;
};

/** Asks PayU directly for a transaction's status (verify_payment API). Returns null if unknown. */
export async function verifyPayUPayment(txnid: string): Promise<PayUVerifyResult | null> {
  const { key, salt, verifyUrl } = getPayUConfig();
  const command = "verify_payment";
  const hash = sha512([key, command, txnid, salt].join("|"));
  const body = new URLSearchParams({ key, command, var1: txnid, hash });

  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(verifyUrl, {
        method: "POST",
        body,
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(10_000),
        cache: "no-store",
      });
      if (response.status >= 500) throw new Error(`PayU verify HTTP ${response.status}`);
      if (!response.ok) return null;
      const json = await response.json();
      const detail = json?.transaction_details?.[txnid];
      if (!detail) return null;
      return {
        status: String(detail.status || "").toLowerCase(),
        amount: String(detail.amt ?? detail.transaction_amount ?? detail.amount ?? ""),
        paymentId: String(detail.mihpayid || ""),
      };
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 400 * 2 ** attempt));
    }
  }
  console.error("PayU verify_payment failed", { txnid, reason: lastError instanceof Error ? lastError.message : "unknown" });
  return null;
}

export type PayUConfirmation = {
  txnid: string;
  status: string;
  amount: string;
  paymentId: string;
  via: "hash" | "verify_api";
};

/**
 * Decides what really happened to a PayU payment. A valid response hash is
 * trusted; otherwise PayU's verify_payment API is the authority. Never trust the
 * posted body alone.
 */
export async function confirmPayUPayment(data: Record<string, string>): Promise<PayUConfirmation | null> {
  const txnid = data.txnid || "";
  if (!txnid) return null;

  if (verifyPayUResponseHash(data)) {
    return {
      txnid,
      status: (data.status || "").toLowerCase(),
      amount: data.amount || "",
      paymentId: data.mihpayid || "",
      via: "hash",
    };
  }

  console.warn("PayU response hash mismatch, falling back to verify_payment", { txnid });
  const verified = await verifyPayUPayment(txnid);
  if (!verified) return null;
  return { txnid, ...verified, via: "verify_api" };
}
