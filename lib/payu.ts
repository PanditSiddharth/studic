import "server-only";
import { createHash, timingSafeEqual } from "crypto";

export type PayUConfig = {
  key: string;
  salt: string;
  paymentUrl: string;
  isTest: boolean;
};

export function getPayUConfig(): PayUConfig {
  const key = process.env.PAYU_KEY;
  const salt = process.env.PAYU_SALT;
  if (!key || !salt) {
    throw new Error("PayU credentials are not configured (PAYU_KEY / PAYU_SALT)");
  }
  const isTest = (process.env.PAYU_ENV || "test").toLowerCase() !== "live";
  return {
    key,
    salt,
    isTest,
    paymentUrl: isTest ? "https://test.payu.in/_payment" : "https://secure.payu.in/_payment",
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

/**
 * Verifies the response hash PayU sends to surl/furl:
 * sha512([additionalCharges|]salt|status||||||udf5|udf4|udf3|udf2|udf1|email|firstname|productinfo|amount|txnid|key)
 */
export function verifyPayUResponseHash(data: Record<string, string>) {
  const { key, salt } = getPayUConfig();
  const received = (data.hash || "").toLowerCase();
  if (!/^[a-f\d]{128}$/.test(received)) return false;

  const parts = [
    salt,
    data.status || "",
    "", "", "", "", "",
    data.udf5 || "",
    data.udf4 || "",
    data.udf3 || "",
    data.udf2 || "",
    data.udf1 || "",
    data.email || "",
    data.firstname || "",
    data.productinfo || "",
    data.amount || "",
    data.txnid || "",
    data.key || key,
  ];
  if (data.additionalCharges) parts.unshift(data.additionalCharges);

  const expected = sha512(parts.join("|"));
  return timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(received, "hex")) && (data.key || key) === key;
}
