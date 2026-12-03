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
  let body: { type?: "favorite" | "blacklist"; active?: boolean };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求格式错误" }, { status: 400 });
  }

  if (body.type !== "favorite" && body.type !== "blacklist") {
    return NextResponse.json({ error: "无效的偏好类型" }, { status: 400 });
  }

  const db = getDb();
  const exists = db.prepare("SELECT id FROM restaurants WHERE id = ?").get(id);
  if (!exists) {
    return NextResponse.json({ error: "餐厅不存在" }, { status: 404 });
  }

  const active = Boolean(body.active);
  const opposite = body.type === "favorite" ? "blacklist" : "favorite";
  const now = new Date().toISOString();

  db.exec("BEGIN");
  try {
    if (active) {
      db.prepare(
        `DELETE FROM preferences WHERE user_id = ? AND restaurant_id = ? AND type = ?`
      ).run(user.id, id, opposite);
      db.prepare(
        `INSERT OR REPLACE INTO preferences (user_id, restaurant_id, type, created_at)
         VALUES (?, ?, ?, ?)`
      ).run(user.id, id, body.type, now);
    } else {
      db.prepare(
        `DELETE FROM preferences WHERE user_id = ? AND restaurant_id = ? AND type = ?`
      ).run(user.id, id, body.type);
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  return NextResponse.json({ restaurant: getRestaurantDetail(id) });
}
