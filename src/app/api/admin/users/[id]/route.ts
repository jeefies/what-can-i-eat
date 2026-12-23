import { NextRequest, NextResponse } from "next/server";
import { requireAdmin, revokeUserWebSessions } from "@/lib/auth";
import { generateToken, getDb } from "@/lib/db";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { error } = await requireAdmin();
  if (error) return error;

  const { id } = await context.params;
  let body: { token?: string; regenerateToken?: boolean };
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const newToken = body.regenerateToken
    ? generateToken(18)
    : (body.token ?? "").trim();

  if (!newToken) {
    return NextResponse.json({ error: "请提供新 Token" }, { status: 400 });
  }

  const db = getDb();
  const res = db
    .prepare("UPDATE users SET token = ? WHERE id = ?")
    .run(newToken, id);

  if (res.changes === 0) {
    return NextResponse.json({ error: "用户不存在" }, { status: 404 });
  }

  revokeUserWebSessions(id, db);
  return NextResponse.json({ id, token: newToken });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireAdmin();
  if (error) return error;

  const { id } = await context.params;
  if (id === user.id) {
    return NextResponse.json(
      { error: "不能删除当前正在使用的管理员账号" },
      { status: 400 }
    );
  }

  const db = getDb();
  const res = db.prepare("DELETE FROM users WHERE id = ?").run(id);
  if (res.changes === 0) {
    return NextResponse.json({ error: "用户不存在" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
