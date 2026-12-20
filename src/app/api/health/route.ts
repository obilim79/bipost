import { NextResponse } from "next/server";
import { getStorageMode } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "bipost",
    storage: getStorageMode(),
    timestamp: Date.now(),
  });
}
