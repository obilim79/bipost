import { NextRequest, NextResponse } from "next/server";
import { addChatMessage, getChatSnapshot } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const clientId = request.headers.get("x-bipost-client") || undefined;
    const data = await getChatSnapshot(clientId);
    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("[GET /api/chat]", error);
    return NextResponse.json(
      { error: "Sohbet yüklenemedi." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const clientId = request.headers.get("x-bipost-client") || undefined;
    const message = await addChatMessage({
      author: typeof body.author === "string" ? body.author : undefined,
      text: typeof body.text === "string" ? body.text : "",
      clientId,
    });
    return NextResponse.json({ message }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Mesaj gönderilemedi.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
