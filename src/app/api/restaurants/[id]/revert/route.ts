import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { generateRevisionId, getDb } from "@/lib/db";
import { getRestaurantDetail, listRestaurantRevisions } from "@/lib/queries";

/**
 * Git-style branch/restore from a historical revision node.
 * Sets parent_id = targetRevisionId (forming a visible branch in the version tree)
 * and reverted_from_id = previous HEAD, then advances HEAD to the newly created commit.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireUser();
  if (error) return error;

  const { id } = await context.params;
  let body: { targetRevisionId?: string; message?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求格式错误" }, { status: 400 });
  }

  const targetRevisionId = (body.targetRevisionId ?? "").trim();
  if (!targetRevisionId) {
    return NextResponse.json({ error: "请指定目标版本节点" }, { status: 400 });
  }

  const db = getDb();
  const restaurant = db
    .prepare("SELECT id, head_revision_id FROM restaurants WHERE id = ?")
    .get(id) as { id: string; head_revision_id: string | null } | undefined;

  if (!restaurant) {
    return NextResponse.json({ error: "餐厅不存在" }, { status: 404 });
  }

  const target = db
    .prepare(
      `SELECT id, zone_id, name, tags, note
       FROM restaurant_revisions
       WHERE id = ? AND restaurant_id = ?`
    )
    .get(targetRevisionId, id) as
    | {
        id: string;
        zone_id: string;
        name: string;
        tags: string;
        note: string;
      }
    | undefined;

  if (!target) {
    return NextResponse.json({ error: "目标版本不存在" }, { status: 404 });
  }

  const zoneExists = db
    .prepare("SELECT id FROM zones WHERE id = ?")
    .get(target.zone_id);
  if (!zoneExists) {
    return NextResponse.json(
      { error: "该历史版本所属的大区域已被删除，无法直接恢复" },
      { status: 400 }
    );
  }

  const newRevId = generateRevisionId();
  const now = new Date().toISOString();
  const message =
    (body.message ?? "").trim().slice(0, 120) ||
    `revert: 恢复到版本 ${target.id.slice(0, 7)}`;

  db.exec("BEGIN");
  try {
    db.prepare(
      `UPDATE restaurants
       SET zone_id = ?, name = ?, tags = ?, note = ?, head_revision_id = ?, updated_at = ?
       WHERE id = ?`
    ).run(target.zone_id, target.name, target.tags, target.note, newRevId, now, id);

    db.prepare(
      `INSERT INTO restaurant_revisions
        (id, restaurant_id, parent_id, reverted_from_id, zone_id, name, tags, note, message, author_id, author_username, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newRevId,
      id,
      target.id,
      restaurant.head_revision_id,
      target.zone_id,
      target.name,
      target.tags,
      target.note,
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

  return NextResponse.json({
    restaurant: getRestaurantDetail(id),
    revisions: listRestaurantRevisions(id),
  });
}
