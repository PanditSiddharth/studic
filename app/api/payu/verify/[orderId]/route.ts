import { NextResponse } from "next/server";
import connectDB from "@/connectDB";
import { OrderModel } from "@/modals/order.model";
import { markOrderPaid } from "@/lib/payment-fulfillment";
import { verifyPayUPayment } from "@/lib/payu";
import { getSessionUser } from "@/server-functions/user";

export const dynamic = "force-dynamic";

/**
 * Re-checks a pending PayU order directly with PayU (verify_payment) and marks it
 * paid if PayU says so. Use it when a callback/webhook never arrived.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ orderId: string }> }) {
  const session = await getSessionUser();
  if (!session?._id) return NextResponse.json({ error: "Sign in to continue" }, { status: 401 });

  const { orderId } = await params;
  try {
    await connectDB();
    const order = await OrderModel.findOne({ orderId, buyer: session._id, paymentProvider: "payu" });
    if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
    if (order.status === "paid") return NextResponse.json({ order_id: order.orderId, status: "paid" });

    // Newest attempts first; stop at the first one PayU reports as successful.
    const txnids = [...(order.providerTxnIds || [])].reverse().slice(0, 5);
    for (const txnid of txnids) {
      const result = await verifyPayUPayment(txnid);
      if (result?.status === "success" && result.amount && Number(result.amount) === Number(order.amount)) {
        const paid = await markOrderPaid(order, "payu", result.paymentId || txnid);
        console.info("PayU verify route", { orderId: order.orderId, txnid, outcome: paid ? "paid" : "not-updated" });
        if (paid) return NextResponse.json({ order_id: paid.orderId, status: "paid" });
      }
    }
    return NextResponse.json({ order_id: order.orderId, status: order.status });
  } catch (error) {
    console.error("PayU verify route failed", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Could not verify this payment" }, { status: 502 });
  }
}
