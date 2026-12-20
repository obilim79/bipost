import { NextRequest, NextResponse } from "next/server";
import { getDirectMessages, sendDirectMessage } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const clientId = request.headers.get("x-bipost-client") || undefined;
    const handle = request.nextUrl.searchParams.get("handle") || undefined;
    const messages = await getDirectMessages({ handle, clientId });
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
    const body = await request.json();
    const clientId =
      request.headers.get("x-bipost-client") ||
      (typeof body.clientId === "string" ? body.clientId : "anon");

    const dm = await sendDirectMessage({
      from: typeof body.from === "string" ? body.from : undefined,
      to: typeof body.to === "string" ? body.to : "",
      text: typeof body.text === "string" ? body.text : "",
      postId: typeof body.postId === "string" ? body.postId : undefined,
      postSnippet:
        typeof body.postSnippet === "string" ? body.postSnippet : undefined,
      clientId,
      alsoPostToChat: Boolean(body.alsoPostToChat),
    });

    return NextResponse.json({ message: dm }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Özel mesaj gönderilemedi.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
