import { NextRequest, NextResponse } from "next/server";
import { deletePost } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const clientId = request.headers.get("x-bipost-client") || undefined;
    const deleted = await deletePost(id, clientId);
    if (!deleted) {
      return NextResponse.json({ error: "İlan bulunamadı." }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "İlan silinemedi.";
    return NextResponse.json({ error: message }, { status: 403 });
  }
}
