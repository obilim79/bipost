import { NextRequest, NextResponse } from "next/server";
import { votePost } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const delta = body.delta === -1 ? -1 : body.delta === 1 ? 1 : null;
    if (!delta) {
      return NextResponse.json({ error: "Geçersiz oy değeri." }, { status: 400 });
    }

    const clientId =
      request.headers.get("x-bipost-client") ||
      (typeof body.clientId === "string" ? body.clientId : "anon");

    const post = await votePost(id, clientId, delta);
    return NextResponse.json({ post });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Oy verilemedi.";
    return NextResponse.json({ error: message }, { status: 404 });
  }
}
