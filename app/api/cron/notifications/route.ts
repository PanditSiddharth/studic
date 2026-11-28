import { NextResponse } from "next/server";
import { processJobs } from "@/lib/notifications/jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const authorized = (request: Request) => {
  const secret = String(process.env.CRON_SECRET || "").trim();
  const header = String(request.headers.get("authorization") || "");
  if (secret && header === `Bearer ${secret}`) return true;
  if (secret && String(request.headers.get("x-cron-secret") || "") === secret) return true;
  // Vercel cron requests carry this header. Trust it only on Vercel, where the
  // platform sets VERCEL=1 and strips user-supplied values for cron invocations.
  if (process.env.VERCEL === "1" && request.headers.get("x-vercel-cron")) return true;
  return false;
};

export async function GET(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await processJobs({ limit: 10, timeBudgetMs: 50_000 });
    return NextResponse.json({ success: true, ...result, at: new Date().toISOString() });
  } catch (error: any) {
    console.error("Notification cron failed", error);
    return NextResponse.json({ error: "Worker failed" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  return GET(request);
}
