import { NextRequest, NextResponse } from "next/server";
import { addComment } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const clientId = request.headers.get("x-bipost-client") || undefined;

    const result = await addComment(
      id,
      typeof body.author === "string" ? body.author : undefined,
      typeof body.text === "string" ? body.text : "",
      clientId
    );
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Yorum eklenemedi.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
