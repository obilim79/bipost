import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth";
import { deletePost } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const session = await getServerSession();
    const actorId =
      session?.uid || request.headers.get("x-bipost-client") || undefined;

    const { deleted, hashtags } = await deletePost(
      id,
      actorId,
      Boolean(session?.isAdmin)
    );
    if (!deleted) {
      return NextResponse.json({ error: "İlan bulunamadı." }, { status: 404 });
    }
    return NextResponse.json({ ok: true, hashtags });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "İlan silinemedi.";
    return NextResponse.json({ error: message }, { status: 403 });
  }
}
