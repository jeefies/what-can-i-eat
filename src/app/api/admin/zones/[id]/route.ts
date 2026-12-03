import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { error } = await requireAdmin();
  if (error) return error;

  const { id } = await context.params;
  let body: { name?: string; description?: string; sortOrder?: number };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求格式错误" }, { status: 400 });
  }

  const db = getDb();
  const existing = db
    .prepare("SELECT id, name, description, sort_order FROM zones WHERE id = ?")
    .get(id) as
    | { id: string; name: string; description: string; sort_order: number }
    | undefined;

  if (!existing) {
    return NextResponse.json({ error: "大区域不存在" }, { status: 404 });
  }

  const name = (body.name ?? existing.name).trim();
  const description = (body.description ?? existing.description)
    .trim()
    .slice(0, 120);
  const sortOrder =
    typeof body.sortOrder === "number" ? body.sortOrder : existing.sort_order;

  if (!name) {
    return NextResponse.json({ error: "名称不能为空" }, { status: 400 });
  }

  try {
    db.prepare(
      "UPDATE zones SET name = ?, description = ?, sort_order = ? WHERE id = ?"
    ).run(name, description, sortOrder, id);
  } catch {
    return NextResponse.json({ error: "名称与其他大区域冲突" }, { status: 409 });
  }

  return NextResponse.json({ id, name, description, sortOrder });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { error } = await requireAdmin();
  if (error) return error;

  const { id } = await context.params;
  const db = getDb();
  const countRow = db
    .prepare("SELECT COUNT(*) as count FROM restaurants WHERE zone_id = ?")
    .get(id) as { count: number };

  if (Number(countRow.count) > 0) {
    return NextResponse.json(
      { error: "该大区域下仍有餐厅，请先将餐厅移至其他区域后再删除" },
      { status: 400 }
    );
  }

  const res = db.prepare("DELETE FROM zones WHERE id = ?").run(id);
  if (res.changes === 0) {
    return NextResponse.json({ error: "大区域不存在" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
