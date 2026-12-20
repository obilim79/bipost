import { NextRequest, NextResponse } from "next/server";
import { attachSessionCookie } from "@/lib/auth";
import { authenticateUser } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const session = await authenticateUser({
      username: typeof body.username === "string" ? body.username : "",
      password: typeof body.password === "string" ? body.password : "",
    });
    const response = NextResponse.json({ user: session });
    attachSessionCookie(response, session);
    return response;
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Giriş yapılamadı.";
    return NextResponse.json({ error: message }, { status: 401 });
  }
}
