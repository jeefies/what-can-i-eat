import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { generateRevisionId, getDb, safeParseStringArray } from "@/lib/db";
import { getRestaurantDetail } from "@/lib/queries";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { error } = await requireUser();
  if (error) return error;

  const { id } = await context.params;
  const detail = getRestaurantDetail(id);
  if (!detail) {
    return NextResponse.json({ error: "餐厅不存在" }, { status: 404 });
  }

  return NextResponse.json({ restaurant: detail });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireUser();
  if (error) return error;

  const { id } = await context.params;
  let body: {
    zoneId?: string;
    name?: string;
    tags?: string[];
    note?: string;
    message?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求格式错误" }, { status: 400 });
  }

  const db = getDb();
  const current = db
    .prepare(
      `SELECT id, zone_id, name, tags, note, head_revision_id
       FROM restaurants WHERE id = ?`
    )
    .get(id) as
    | {
        id: string;
        zone_id: string;
        name: string;
        tags: string;
        note: string;
        head_revision_id: string | null;
      }
    | undefined;

  if (!current) {
    return NextResponse.json({ error: "餐厅不存在" }, { status: 404 });
  }

  const nextZoneId = (body.zoneId ?? current.zone_id).trim();
  const nextName = (body.name ?? current.name).trim();
  const nextNote = (body.note ?? current.note).trim().slice(0, 300);
  const nextTags = Array.isArray(body.tags)
    ? Array.from(
        new Set(
          body.tags
            .filter((t): t is string => typeof t === "string")
            .map((t) => t.trim().slice(0, 20))
            .filter(Boolean)
        )
      ).slice(0, 12)
    : safeParseStringArray(current.tags);

  if (!nextName || nextName.length > 50) {
    return NextResponse.json(
      { error: "餐厅名称不能为空且不超过 50 字符" },
      { status: 400 }
    );
  }

  const zoneExists = db
    .prepare("SELECT id FROM zones WHERE id = ?")
    .get(nextZoneId);
  if (!zoneExists) {
    return NextResponse.json({ error: "所选大区域不存在" }, { status: 400 });
  }

  const tagsJson = JSON.stringify(nextTags);
  const message =
    (body.message ?? "").trim().slice(0, 120) || "edit: 更新餐厅信息";
  const revId = generateRevisionId();
  const now = new Date().toISOString();

  db.exec("BEGIN");
  try {
    db.prepare(
      `UPDATE restaurants
       SET zone_id = ?, name = ?, tags = ?, note = ?, head_revision_id = ?, updated_at = ?
       WHERE id = ?`
    ).run(nextZoneId, nextName, tagsJson, nextNote, revId, now, id);

    db.prepare(
      `INSERT INTO restaurant_revisions
        (id, restaurant_id, parent_id, reverted_from_id, zone_id, name, tags, note, message, author_id, author_username, created_at)
       VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      revId,
      id,
      current.head_revision_id,
      nextZoneId,
      nextName,
      tagsJson,
      nextNote,
      message,
      user.id,
      user.username,
      now
    );
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  return NextResponse.json({ restaurant: getRestaurantDetail(id) });
}
