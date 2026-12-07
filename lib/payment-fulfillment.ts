import "server-only";
import { EnrollmentModel } from "@/modals/enrollment.model";
import { OrderModel, type IOrder, type PaymentProvider } from "@/modals/order.model";

/** Gives the buyer access to the course of a paid order. Safe to call many times. */
export async function activateCourse(order: IOrder | null) {
  if (!order?.course) return;
  await EnrollmentModel.updateOne(
    { user: order.buyer, course: order.course },
    {
      $setOnInsert: {
        user: order.buyer,
        course: order.course,
        order: order._id,
        enrolledAt: new Date(),
        progressPercent: 0,
      },
      $set: { status: "active" },
    },
    { upsert: true }
  );
}

/**
 * Marks a pending order as paid exactly once (atomic), then activates access.
 * Browser callbacks and provider webhooks can both call this; the second call
 * is a harmless no-op. Returns the paid order, or null if it cannot be paid
 * (cancelled/refunded/paid with a different payment).
 */
export async function markOrderPaid(order: IOrder, provider: PaymentProvider, paymentId: string) {
  const paid = await OrderModel.findOneAndUpdate(
    { _id: order._id, status: "pending" },
    {
      $set: {
        status: "paid",
        paidAt: new Date(),
        paymentProvider: provider,
        providerPaymentId: paymentId,
        transactionId: paymentId,
      },
    },
    { new: true }
  );
  if (paid) {
    await activateCourse(paid);
    return paid;
  }

  const current = await OrderModel.findById(order._id);
  if (current?.status === "paid" && current.providerPaymentId === paymentId) {
    await activateCourse(current);
    return current;
  }
  return null;
}

/**
 * PayU txnid is `<orderId>-<6 chars>` and changes on every attempt, so a late
 * payment for an older attempt still maps back to its order via the prefix.
 */
export async function findPayUOrder(txnid: string) {
  if (!txnid) return null;
  const direct = await OrderModel.findOne({ providerOrderId: txnid, paymentProvider: "payu" });
  if (direct) return direct;
  const orderId = txnid.slice(0, -7);
  if (!orderId) return null;
  return OrderModel.findOne({ orderId, paymentProvider: "payu" });
}

export async function findRazorpayOrder(razorpayOrderId: string) {
  if (!razorpayOrderId) return null;
  return OrderModel.findOne({ providerOrderId: razorpayOrderId, paymentProvider: "razorpay" });
}
