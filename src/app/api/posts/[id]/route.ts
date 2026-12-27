import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth";
import { deletePost, updatePost } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession();
    if (!session) {
      return NextResponse.json(
        { error: "İlan düzenlemek için giriş yapmalısınız." },
        { status: 401 }
      );
    }

    const { id } = await context.params;
    const body = await request.json();
    const actorId =
      session.uid || request.headers.get("x-bipost-client") || undefined;

    const { post, hashtags } = await updatePost(
      id,
      {
        text: body.text,
        category: body.category,
        price: body.price,
        location: body.location,
        lat: body.lat,
        lng: body.lng,
        contact: body.contact,
        link: body.link,
        color: body.color,
      },
      session.uid,
      Boolean(session.isAdmin),
      actorId
    );

    return NextResponse.json({ post, hashtags });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "İlan güncellenemedi.";
    const status = message.includes("Yalnızca kendi")
      ? 403
      : message.includes("bulunamadı")
        ? 404
        : 400;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession();
    if (!session) {
      return NextResponse.json(
        { error: "İlan silmek için giriş yapmalısınız." },
        { status: 401 }
      );
    }

    const { id } = await context.params;
    const { deleted, hashtags } = await deletePost(
      id,
      session.uid,
      Boolean(session.isAdmin)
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
