import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth";
import { deleteComment } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string; commentId: string }> }
) {
  try {
    const { id, commentId } = await context.params;
    const session = await getServerSession();
    const actorId =
      session?.uid || request.headers.get("x-bipost-client") || undefined;

    const post = await deleteComment(
      id,
      commentId,
      actorId,
      Boolean(session?.isAdmin)
    );
    return NextResponse.json({ post });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Yorum silinemedi.";
    return NextResponse.json({ error: message }, { status: 403 });
  }
}
