import { NextResponse } from "next/server";
import { checkStorageHealth } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET() {
  const health = await checkStorageHealth();
  return NextResponse.json(
    {
      ok: health.connected,
      service: "bipostit",
      storage: health.storage,
      connected: health.connected,
      ...(health.error ? { error: health.error } : {}),
      timestamp: Date.now(),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
