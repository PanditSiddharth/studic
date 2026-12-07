import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import mongoose from "mongoose";
import connectDB from "@/connectDB";
import { CourseModel } from "@/modals/course.model";
import { EnrollmentModel } from "@/modals/enrollment.model";
import { OrderModel } from "@/modals/order.model";
import { ProductModel } from "@/modals/product.model";
import { UserModel } from "@/modals/user.model";
import { buildPayUHash, getPayUConfig } from "@/lib/payu";
import { getSessionUser } from "@/server-functions/user";

type CheckoutItem = { itemType: "product" | "course"; itemId: string; returnPath?: string; phone?: string };

const safeReturnPath = (value: unknown) =>
  typeof value === "string" && value.startsWith("/") && !value.startsWith("//") && value.length < 200 ? value : "/";

const clean = (value: string, max: number) => value.replace(/[|<>"'&]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

const tenDigits = (value: unknown) => String(value ?? "").replace(/\D/g, "").slice(-10);

// PayU: txnid must be unique per attempt, alphanumeric, max 25 characters.
const newTxnId = () => `P${Date.now().toString(36)}${randomUUID().replace(/-/g, "").slice(0, 8)}`.toUpperCase().slice(0, 25);

export async function POST(request: Request) {
  const session = await getSessionUser();
  if (!session?._id) {
    return NextResponse.json({ error: "Sign in to continue" }, { status: 401 });
  }

  let input: CheckoutItem;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  if (
    !input ||
    !["product", "course"].includes(input.itemType) ||
    typeof input.itemId !== "string" ||
    !mongoose.isValidObjectId(input.itemId)
  ) {
    return NextResponse.json({ error: "Choose a valid item to purchase" }, { status: 400 });
  }

  try {
    await connectDB();

    let title: string;
    let price: number;
    let currency: string;
    let itemFilter: Record<string, unknown>;

    if (input.itemType === "product") {
      const product = await ProductModel.findOne({
        _id: input.itemId,
        $or: [{ status: "published" }, { status: { $exists: false } }],
      }).select("title price currency");
      if (!product) return NextResponse.json({ error: "This product is not available" }, { status: 404 });
      const purchased = await OrderModel.exists({ buyer: session._id, product: product._id, status: "paid" });
      const bundledCourses = await CourseModel.find({
        products: product._id,
        status: { $in: ["published", "unlisted"] },
      }).distinct("_id");
      const enrolledInBundle = bundledCourses.length
        ? await EnrollmentModel.exists({
          user: session._id,
          course: { $in: bundledCourses },
          status: { $ne: "revoked" },
        })
        : false;
      if (purchased || enrolledInBundle) {
        return NextResponse.json({ error: "You already have access to this product" }, { status: 409 });
      }
      title = product.title;
      price = Number(product.price);
      currency = product.currency || "INR";
      itemFilter = { product: product._id };
    } else {
      const course = await CourseModel.findOne({
        _id: input.itemId,
        status: "published",
      }).select("title price currency accessType");
      if (!course) return NextResponse.json({ error: "This course is not available" }, { status: 404 });
      const [purchased, enrollment] = await Promise.all([
        OrderModel.exists({ buyer: session._id, course: course._id, status: "paid" }),
        EnrollmentModel.exists({ user: session._id, course: course._id, status: { $ne: "revoked" } }),
      ]);
      if (purchased || enrollment) {
        return NextResponse.json({ error: "You already have access to this course" }, { status: 409 });
      }
      title = course.title;
      price = Number(course.price);
      currency = course.currency || "INR";
      itemFilter = { course: course._id };
      if (course.accessType === "free" || price <= 0) {
        return NextResponse.json({ error: "This course does not require payment" }, { status: 400 });
      }
    }

    currency = currency.toUpperCase();
    if (currency !== "INR") {
      return NextResponse.json({ error: "PayU only supports INR payments" }, { status: 400 });
    }
    if (!Number.isFinite(price) || price < 1) {
      return NextResponse.json({ error: "The minimum payment amount is 1.00" }, { status: 400 });
    }

    // Throws a clear error if PAYU_KEY / PAYU_SALT / PAYU_ENV are missing or wrong.
    const { key, paymentUrl } = getPayUConfig();

    const buyer = await UserModel.findById(session._id).select("name email phone").lean();
    const firstname = clean(String(buyer?.name || session.name || "Student"), 60) || "Student";
    const email = String(buyer?.email || session.email || "").trim();
    if (!email) {
      return NextResponse.json({ error: "Add an email to your account to continue" }, { status: 400 });
    }

    // PayU needs a phone number. Use the saved one, else the one the customer just typed.
    let phone = tenDigits(buyer?.phone || session.phone);
    if (phone.length !== 10) {
      const typed = tenDigits(input.phone);
      if (typed.length !== 10) {
        return NextResponse.json({ error: "Enter your 10-digit mobile number to pay with PayU", code: "PHONE_REQUIRED" }, { status: 400 });
      }
      phone = typed;
      // Remember it for next time; failure here must not block the payment.
      try {
        await UserModel.updateOne({ _id: session._id, $or: [{ phone: { $exists: false } }, { phone: "" }, { phone: null }] }, { $set: { phone } });
      } catch {
        /* ignore */
      }
    }

    const existingOrder = await OrderModel.findOne({
      buyer: session._id,
      ...itemFilter,
      status: "pending",
      paymentProvider: "payu",
      amount: price,
      currency,
    }).sort({ createdOn: -1 });

    const order = existingOrder || await OrderModel.create({
      orderId: `STD-${Date.now().toString(36).toUpperCase()}-${randomUUID().slice(0, 8).toUpperCase()}`,
      status: "pending",
      buyer: session._id,
      ...itemFilter,
      itemType: input.itemType,
      amount: price,
      currency,
      paymentProvider: "payu",
    });

    const txnid = newTxnId();
    const amount = price.toFixed(2);
    const productinfo = clean(title, 100) || "Studic purchase";
    const udf1 = safeReturnPath(input.returnPath);

    order.providerOrderId = txnid;
    order.providerTxnIds = [...(order.providerTxnIds || []), txnid];
    order.paymentProvider = "payu";
    await order.save();

    const base = (process.env.DOMAIN || process.env.NEXT_PUBLIC_DOMAIN || new URL(request.url).origin).replace(/\/$/, "");
    const callback = `${base}/api/payu/callback`;

    const hash = buildPayUHash({ txnid, amount, productinfo, firstname, email, udf1 });
    console.info("PayU initiate", { orderId: order.orderId, txnid });

    return NextResponse.json({
      action: paymentUrl,
      fields: {
        key,
        txnid,
        amount,
        productinfo,
        firstname,
        email,
        phone,
        surl: callback,
        furl: callback,
        udf1,
        hash,
      },
    });
  } catch (error) {
    console.error("PayU order creation failed", error instanceof Error ? error.message : error);
    const message = error instanceof Error && /PAYU_/.test(error.message)
      ? "PayU is not configured on the server. Please use the other payment option."
      : "Could not create a payment order";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
