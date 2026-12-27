import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth";
import { createPost, getBoardSnapshot } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession();
    const { searchParams } = request.nextUrl;
    const actorId =
      session?.uid ||
      request.headers.get("x-bipost-client") ||
      searchParams.get("clientId") ||
      undefined;
    const query = searchParams.get("q") || undefined;
    const tag = searchParams.get("tag") || undefined;
    const category = searchParams.get("category") || undefined;
    const sortParam = searchParams.get("sort");
    const sort = sortParam === "popular" ? "popular" : "newest";

    const data = await getBoardSnapshot({
      actorId,
      sessionUserId: session?.uid,
      isAdmin: Boolean(session?.isAdmin),
      query,
      tag,
      category,
      sort,
    });
    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("[GET /api/posts]", error);
    return NextResponse.json(
      { error: "İlanlar yüklenirken bir hata oluştu." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession();
    const body = await request.json();
    const actorId =
      session?.uid ||
      request.headers.get("x-bipost-client") ||
      (typeof body.clientId === "string" ? body.clientId : undefined);

    const { post, hashtags } = await createPost({
      author: session?.handle || body.author,
      contact: body.contact || session?.contact,
      category: body.category,
      price: body.price,
      location: body.location,
      lat: body.lat ?? null,
      lng: body.lng ?? null,
      text: typeof body.text === "string" ? body.text : "",
      image: body.image,
      file: body.file ?? null,
      link: body.link,
      color: body.color,
      actorId,
      sessionUserId: session?.uid,
      isAdmin: Boolean(session?.isAdmin),
    });

    return NextResponse.json({ post, hashtags }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "İlan yayınlanamadı.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
