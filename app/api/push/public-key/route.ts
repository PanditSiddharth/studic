import { NextResponse } from "next/server";
import { getVapidConfig } from "@/lib/notifications/push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const config = getVapidConfig();
  if (!config) {
    return NextResponse.json(
      { error: "Browser notifications are not configured on this deployment." },
      { status: 503 }
    );
  }
  return NextResponse.json(
    { publicKey: config.publicKey },
    { headers: { "Cache-Control": "public, max-age=3600" } }
  );
}
