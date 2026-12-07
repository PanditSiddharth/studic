import { NextResponse } from "next/server";
import connectDB from "@/connectDB";
import { findPayUOrder, markOrderPaid } from "@/lib/payment-fulfillment";
import { confirmPayUPayment } from "@/lib/payu";

export const dynamic = "force-dynamic";

async function readBody(request: Request) {
  const type = request.headers.get("content-type") || "";
  const data: Record<string, string> = {};
  if (type.includes("application/json")) {
    const json = await request.json();
    Object.entries(json || {}).forEach(([key, value]) => {
      if (value !== null && value !== undefined && typeof value !== "object") data[key] = String(value);
    });
  } else {
    const form = await request.formData();
    form.forEach((value, key) => {
      if (typeof value === "string") data[key] = value;
    });
  }
  return data;
}

export async function POST(request: Request) {
  let data: Record<string, string>;
  try {
    data = await readBody(request);
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  try {
    await connectDB();
    const order = await findPayUOrder(data.txnid);
    if (!order) return NextResponse.json({ received: true });

    const result = await confirmPayUPayment(data);
    // Could not confirm (bad hash and PayU cannot vouch for it): reject.
    if (!result) return NextResponse.json({ error: "Could not verify payment" }, { status: 400 });

    // Failures need no action: the order stays pending so the customer can retry.
    if (result.status !== "success") return NextResponse.json({ received: true });

    if (!result.amount || Number(result.amount) !== Number(order.amount)) {
      console.error("PayU webhook amount mismatch", { orderId: order.orderId, txnid: data.txnid });
      return NextResponse.json({ received: true });
    }

    const paid = await markOrderPaid(order, "payu", result.paymentId || data.txnid);
    if (!paid) console.error("PayU webhook: order could not be marked paid", { orderId: order.orderId });
    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("PayU webhook failed", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }
}
