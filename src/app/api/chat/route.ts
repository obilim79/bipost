import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth";
import { addChatMessage, getChatSnapshot } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession();
    const actorId =
      session?.uid || request.headers.get("x-bipost-client") || undefined;
    const data = await getChatSnapshot(actorId, Boolean(session?.isAdmin));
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
    const session = await getServerSession();
    const body = await request.json();
    const actorId =
      session?.uid || request.headers.get("x-bipost-client") || undefined;
    const message = await addChatMessage({
      author:
        session?.handle ||
        (typeof body.author === "string" ? body.author : undefined),
      text: typeof body.text === "string" ? body.text : "",
      actorId,
      isAdmin: Boolean(session?.isAdmin),
    });
    return NextResponse.json({ message }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Mesaj gönderilemedi.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
