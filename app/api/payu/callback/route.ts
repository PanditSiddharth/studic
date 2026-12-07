import { NextResponse } from "next/server";
import connectDB from "@/connectDB";
import { OrderModel } from "@/modals/order.model";
import { findPayUOrder, markOrderPaid } from "@/lib/payment-fulfillment";
import { confirmPayUPayment } from "@/lib/payu";

export const dynamic = "force-dynamic";

const safeReturnPath = (value: unknown) =>
  typeof value === "string" && value.startsWith("/") && !value.startsWith("//") ? value : "/";

function redirectTo(request: Request, path: string, result: "success" | "failed" | "cancelled" | "error", message?: string) {
  const base = (process.env.DOMAIN || process.env.NEXT_PUBLIC_DOMAIN || new URL(request.url).origin).replace(/\/$/, "");
  const url = new URL(path, base);
  url.searchParams.set("payment", result);
  if (message) url.searchParams.set("message", message);
  // 303 so the browser turns PayU's POST into a GET.
  return NextResponse.redirect(url, 303);
}

export async function POST(request: Request) {
  const data: Record<string, string> = {};
  try {
    const form = await request.formData();
    form.forEach((value, key) => {
      if (typeof value === "string") data[key] = value;
    });
  } catch {
    return redirectTo(request, "/", "error", "Invalid payment response");
  }

  const returnPath = safeReturnPath(data.udf1);
  const txnid = data.txnid || "";

  try {
    await connectDB();
    const order = await findPayUOrder(txnid);
    if (!order) {
      console.warn("PayU callback: order not found", { txnid });
      return redirectTo(request, returnPath, "error", "Payment order not found");
    }

    // Trusts a valid hash, otherwise asks PayU's verify_payment API.
    const result = await confirmPayUPayment(data);
    if (!result) {
      console.warn("PayU callback: could not confirm payment", { txnid, orderId: order.orderId });
      return redirectTo(request, returnPath, "error", "Could not verify this payment");
    }
    console.info("PayU callback", { orderId: order.orderId, txnid, status: result.status, via: result.via });

    if (result.status !== "success") {
      if (order.status === "paid") return redirectTo(request, returnPath, "success");
      if (result.status === "pending") return redirectTo(request, returnPath, "error", "Payment is still pending. Please check again in a few minutes.");
      await OrderModel.updateOne(
        { _id: order._id, status: "pending" },
        { $set: { failureReason: String(data.error_Message || data.field9 || result.status || "Payment failed").slice(0, 1000) } }
      );
      return redirectTo(request, returnPath, result.status === "usercancelled" ? "cancelled" : "failed");
    }

    // The amount PayU reports must match what we charged.
    if (!result.amount || Number(result.amount) !== Number(order.amount)) {
      console.error("PayU callback amount mismatch", { orderId: order.orderId, txnid });
      return redirectTo(request, returnPath, "error", "Payment amount mismatch");
    }

    const paid = await markOrderPaid(order, "payu", result.paymentId || txnid);
    if (!paid) return redirectTo(request, returnPath, "error", "Order status changed; contact support if money was deducted");
    return redirectTo(request, returnPath, "success");
  } catch (error) {
    console.error("PayU callback failed", error instanceof Error ? error.message : error);
    return redirectTo(request, returnPath, "error", "Could not verify this payment");
  }
}

// PayU may send the user back with GET if they abort on the gateway page.
export async function GET(request: Request) {
  return redirectTo(request, "/", "cancelled");
}
