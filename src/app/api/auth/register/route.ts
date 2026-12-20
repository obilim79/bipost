import { NextRequest, NextResponse } from "next/server";
import { attachSessionCookie } from "@/lib/auth";
import { registerUser } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const session = await registerUser({
      username: typeof body.username === "string" ? body.username : "",
      password: typeof body.password === "string" ? body.password : "",
      contact: typeof body.contact === "string" ? body.contact : "",
    });
    const response = NextResponse.json({ user: session }, { status: 201 });
    attachSessionCookie(response, session);
    return response;
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Kayıt tamamlanamadı.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
