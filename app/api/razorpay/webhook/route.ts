import { createHmac, timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import connectDB from "@/connectDB";
import { findRazorpayOrder, markOrderPaid } from "@/lib/payment-fulfillment";

export const dynamic = "force-dynamic";

type RazorpayPayment = { id?: string; order_id?: string; amount?: number; currency?: string; status?: string };
type RazorpayEvent = {
  event?: string;
  payload?: {
    payment?: { entity?: RazorpayPayment };
    order?: { entity?: { id?: string } };
  };
};

function signatureValid(body: string, signature: string, secret: string) {
  if (!/^[a-f\d]{64}$/i.test(signature)) return false;
  const expected = createHmac("sha256", secret).update(body).digest("hex");
  return timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(signature, "hex"));
}

export async function POST(request: Request) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) {
    console.error("Razorpay webhook called but RAZORPAY_WEBHOOK_SECRET is not set");
    return NextResponse.json({ error: "Webhook not configured" }, { status: 500 });
  }

  const body = await request.text();
  const signature = request.headers.get("x-razorpay-signature") || "";
  if (!signatureValid(body, signature, secret)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  let event: RazorpayEvent;
  try {
    event = JSON.parse(body);
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  // Only act on successful payments; acknowledge everything else so Razorpay stops retrying.
  if (event.event !== "payment.captured" && event.event !== "order.paid") {
    return NextResponse.json({ received: true });
  }

  const payment = event.payload?.payment?.entity;
  const razorpayOrderId = payment?.order_id || event.payload?.order?.entity?.id || "";
  if (!payment?.id || !razorpayOrderId || (payment.status && payment.status !== "captured")) {
    return NextResponse.json({ received: true });
  }

  try {
    await connectDB();
    const order = await findRazorpayOrder(razorpayOrderId);
    if (!order) {
      // Not one of ours (or not created yet): ack so it is not retried forever.
      return NextResponse.json({ received: true });
    }

    if (order.status === "paid" && order.providerPaymentId === payment.id) {
      return NextResponse.json({ received: true });
    }

    const expectedAmount = Math.round(Number(order.amount) * 100);
    if (payment.amount !== expectedAmount || (payment.currency || "INR").toUpperCase() !== (order.currency || "INR")) {
      console.error("Razorpay webhook amount mismatch", { orderId: order.orderId, got: payment.amount, expectedAmount });
      return NextResponse.json({ received: true });
    }

    const paid = await markOrderPaid(order, "razorpay", payment.id);
    if (!paid) console.error("Razorpay webhook: order could not be marked paid", order.orderId);
    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("Razorpay webhook failed", error);
    // 500 makes Razorpay retry later.
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }
}
