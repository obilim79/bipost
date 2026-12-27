import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth";
import { votePost } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const session = await getServerSession();
    const body = await request.json();
    const delta = body.delta === -1 ? -1 : body.delta === 1 ? 1 : null;
    if (!delta) {
      return NextResponse.json({ error: "Geçersiz oy değeri." }, { status: 400 });
    }

    const actorId =
      session?.uid ||
      request.headers.get("x-bipost-client") ||
      (typeof body.clientId === "string" ? body.clientId : "anon");

    const post = await votePost(
      id,
      actorId,
      delta,
      Boolean(session?.isAdmin),
      session?.uid
    );
    return NextResponse.json({ post });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Oy verilemedi.";
    return NextResponse.json({ error: message }, { status: 404 });
  }
}
