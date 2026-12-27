import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth";
import { addComment } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const session = await getServerSession();
    const body = await request.json();
    const actorId =
      session?.uid || request.headers.get("x-bipost-client") || undefined;

    const result = await addComment(
      id,
      session?.handle ||
        (typeof body.author === "string" ? body.author : undefined),
      typeof body.text === "string" ? body.text : "",
      actorId,
      Boolean(session?.isAdmin),
      session?.uid
    );
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Yorum eklenemedi.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
