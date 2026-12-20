import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth";
import { deleteChatMessage } from "@/lib/storage";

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

    const deleted = await deleteChatMessage(
      id,
      actorId,
      Boolean(session?.isAdmin)
    );
    if (!deleted) {
      return NextResponse.json(
        { error: "Sohbet mesajı bulunamadı." },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Mesaj silinemedi.";
    return NextResponse.json({ error: message }, { status: 403 });
  }
}
