import { NextResponse } from "next/server";
import connectDB from "@/connectDB";
import { OrderModel } from "@/modals/order.model";
import { findPayUOrder, markOrderPaid } from "@/lib/payment-fulfillment";
import { verifyPayUResponseHash } from "@/lib/payu";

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

  try {
    if (!verifyPayUResponseHash(data)) {
      return redirectTo(request, returnPath, "error", "Payment signature is invalid");
    }

    await connectDB();
    const order = await findPayUOrder(data.txnid);
    if (!order) return redirectTo(request, returnPath, "error", "Payment order not found");

    if (data.status !== "success") {
      if (order.status === "paid") return redirectTo(request, returnPath, "success");
      await OrderModel.updateOne(
        { _id: order._id, status: "pending" },
        { $set: { failureReason: String(data.error_Message || data.field9 || data.status || "Payment failed").slice(0, 1000) } }
      );
      return redirectTo(request, returnPath, data.status === "userCancelled" ? "cancelled" : "failed");
    }

    // Amount in the signed response must match what we charged.
    if (Number(data.amount) !== Number(order.amount)) {
      return redirectTo(request, returnPath, "error", "Payment amount mismatch");
    }

    const paid = await markOrderPaid(order, "payu", data.mihpayid || data.txnid);
    if (!paid) return redirectTo(request, returnPath, "error", "Order status changed; contact support if money was deducted");
    return redirectTo(request, returnPath, "success");
  } catch (error) {
    console.error("PayU callback failed", error);
    return redirectTo(request, returnPath, "error", "Could not verify this payment");
  }
}

// PayU may send the user back with GET if they abort on the gateway page.
export async function GET(request: Request) {
  return redirectTo(request, "/", "cancelled");
}
