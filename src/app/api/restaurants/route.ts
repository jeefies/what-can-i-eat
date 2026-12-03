import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { generateRevisionId, getDb } from "@/lib/db";
import { getRestaurantDetail, listRestaurants } from "@/lib/queries";

export async function GET() {
  const { error } = await requireUser();
  if (error) return error;

  return NextResponse.json({ restaurants: listRestaurants() });
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireUser();
  if (error) return error;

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

  const zoneId = (body.zoneId ?? "").trim();
  const name = (body.name ?? "").trim();
  const note = (body.note ?? "").trim().slice(0, 300);
  const message = (body.message ?? "").trim().slice(0, 120) || "init: 创建餐厅词条";
  const tags = Array.isArray(body.tags)
    ? Array.from(
        new Set(
          body.tags
            .filter((t): t is string => typeof t === "string")
            .map((t) => t.trim().slice(0, 20))
            .filter(Boolean)
        )
      ).slice(0, 12)
    : [];

  if (!zoneId) {
    return NextResponse.json({ error: "请选择所属大区域" }, { status: 400 });
  }
  if (!name || name.length > 50) {
    return NextResponse.json(
      { error: "餐厅名称不能为空且不超过 50 字符" },
      { status: 400 }
    );
  }

  const db = getDb();
  const zoneExists = db.prepare("SELECT id FROM zones WHERE id = ?").get(zoneId);
  if (!zoneExists) {
    return NextResponse.json({ error: "所选大区域不存在" }, { status: 400 });
  }

  const id = crypto.randomUUID();
  const revId = generateRevisionId();
  const now = new Date().toISOString();
  const tagsJson = JSON.stringify(tags);

  db.exec("BEGIN");
  try {
    db.prepare(
      `INSERT INTO restaurants (id, zone_id, name, tags, note, head_revision_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, zoneId, name, tagsJson, note, revId, now, now);

    db.prepare(
      `INSERT INTO restaurant_revisions
        (id, restaurant_id, parent_id, reverted_from_id, zone_id, name, tags, note, message, author_id, author_username, created_at)
       VALUES (?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      revId,
      id,
      zoneId,
      name,
      tagsJson,
      note,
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

  return NextResponse.json(
    { restaurant: getRestaurantDetail(id) },
    { status: 201 }
  );
}
