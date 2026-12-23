import { NextRequest, NextResponse } from "next/server";
import { attachSessionCookie } from "@/lib/auth";
import { consumeWebLoginTicket } from "@/lib/bot-web-login";

export async function POST(req: NextRequest) {
  let body: { ticket?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求格式错误" }, { status: 400 });
  }

  const ticket = typeof body?.ticket === "string" ? body.ticket.trim() : "";
  const result = consumeWebLoginTicket(ticket);

  if (!result.ok) {
    return NextResponse.json(
      { error: result.message, reason: result.reason },
      { status: result.httpStatus }
    );
  }

  const isHttps =
    req.headers.get("x-forwarded-proto") === "https" ||
    req.nextUrl.protocol === "https:";

  const res = NextResponse.json(
    {
      ok: true,
      redirectTo: result.redirectPath,
      user: result.user,
      expiresAt: result.session.expiresAt,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
  attachSessionCookie(res, result.session.sessionToken, isHttps);
  return res;
}
