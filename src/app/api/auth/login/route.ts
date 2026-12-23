import { NextRequest, NextResponse } from "next/server";
import {
  attachSessionCookie,
  createWebSession,
  verifyCredentials,
} from "@/lib/auth";

export async function POST(req: NextRequest) {
  let body: { username?: string; token?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求格式错误" }, { status: 400 });
  }

  const username = (body.username ?? "").trim();
  const token = (body.token ?? "").trim();

  if (!username || !token) {
    return NextResponse.json(
      { error: "请输入用户名和 Token" },
      { status: 400 }
    );
  }

  const user = verifyCredentials(username, token);
  if (!user) {
    return NextResponse.json(
      { error: "用户名或 Token 不正确" },
      { status: 401 }
    );
  }

  const isHttps =
    req.headers.get("x-forwarded-proto") === "https" ||
    req.nextUrl.protocol === "https:";

  const session = createWebSession(user.id);
  const res = NextResponse.json({ user, expiresAt: session.expiresAt });
  attachSessionCookie(res, session.sessionToken, isHttps);
  return res;
}
