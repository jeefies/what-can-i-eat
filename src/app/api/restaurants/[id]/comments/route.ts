import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getRestaurantDetail } from "@/lib/queries";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireUser();
  if (error) return error;

  const { id } = await context.params;
  let body: { content?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求格式错误" }, { status: 400 });
  }

  const content = (body.content ?? "").trim().slice(0, 500);
  if (!content) {
    return NextResponse.json({ error: "评论内容不能为空" }, { status: 400 });
  }

  const db = getDb();
  const exists = db.prepare("SELECT id FROM restaurants WHERE id = ?").get(id);
  if (!exists) {
    return NextResponse.json({ error: "餐厅不存在" }, { status: 404 });
  }

  const commentId = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO comments (id, user_id, restaurant_id, content, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(commentId, user.id, id, content, now);

  return NextResponse.json(
    { restaurant: getRestaurantDetail(id) },
    { status: 201 }
  );
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireUser();
  if (error) return error;

  const { id } = await context.params;
  const commentId = req.nextUrl.searchParams.get("commentId")?.trim();
  if (!commentId) {
    return NextResponse.json({ error: "缺少 commentId" }, { status: 400 });
  }

  const db = getDb();
  const row = db
    .prepare("SELECT id, user_id FROM comments WHERE id = ? AND restaurant_id = ?")
    .get(commentId, id) as { id: string; user_id: string } | undefined;

  if (!row) {
    return NextResponse.json({ error: "评论不存在" }, { status: 404 });
  }
  if (row.user_id !== user.id && user.role !== "admin") {
    return NextResponse.json({ error: "无权删除他人评论" }, { status: 403 });
  }

  db.prepare("DELETE FROM comments WHERE id = ?").run(commentId);
  return NextResponse.json({ restaurant: getRestaurantDetail(id) });
}
