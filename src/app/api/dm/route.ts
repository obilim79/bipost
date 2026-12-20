import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth";
import { getDirectMessages, sendDirectMessage } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession();
    const actorId =
      session?.uid || request.headers.get("x-bipost-client") || undefined;
    const handle =
      session?.handle ||
      request.nextUrl.searchParams.get("handle") ||
      undefined;
    const messages = await getDirectMessages({
      handle,
      actorId,
      isAdmin: Boolean(session?.isAdmin),
    });
    return NextResponse.json(
      { messages },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("[GET /api/dm]", error);
    return NextResponse.json(
      { error: "Özel mesajlar yüklenemedi." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession();
    const body = await request.json();
    const actorId =
      session?.uid ||
      request.headers.get("x-bipost-client") ||
      (typeof body.clientId === "string" ? body.clientId : "anon");

    const dm = await sendDirectMessage({
      from:
        session?.handle ||
        (typeof body.from === "string" ? body.from : undefined),
      to: typeof body.to === "string" ? body.to : "",
      text: typeof body.text === "string" ? body.text : "",
      postId: typeof body.postId === "string" ? body.postId : undefined,
      postSnippet:
        typeof body.postSnippet === "string" ? body.postSnippet : undefined,
      actorId,
      alsoPostToChat: Boolean(body.alsoPostToChat),
      isAdmin: Boolean(session?.isAdmin),
    });

    return NextResponse.json({ message: dm }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Özel mesaj gönderilemedi.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
