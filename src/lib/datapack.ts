import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { GROUPS } from "./groups";

const PACK_ID = "tongji-jiading@1.0.0";
const PACK_DIR = "resources/tongji-jiading/data";

interface PackPlace {
  id: string;
  name: string;
  kind: "canteen_window" | "restaurant";
  floorId: string | null;
  tags: string[];
  note: string;
}

interface PackZone {
  zone: {
    id: string;
    name: string;
    type: "canteen" | "street" | "mall" | "area";
    description: string;
    floors: Array<{ id: string; floor: string; label: string }>;
  };
  places: PackPlace[];
}

function packDir(): string {
  return path.join(process.cwd(), PACK_DIR);
}

function readZone(file: string): PackZone {
  return JSON.parse(fs.readFileSync(path.join(packDir(), file), "utf8"));
}

function tableHasColumn(db: DatabaseSync, table: string, column: string) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{
    name: string;
  }>;
  return cols.some((c) => c.name === column);
}

export function addColumnIfMissing(
  db: DatabaseSync,
  table: string,
  column: string,
  ddl: string
) {
  if (!tableHasColumn(db, table, column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
  }
}

function count(db: DatabaseSync, sql: string): number {
  return Number((db.prepare(sql).get() as { c: number }).c);
}

/** 食堂整体标签 = 各窗口标签的并集（按出现次数排序） */
function unionTags(places: PackPlace[]): string[] {
  const counts = new Map<string, number>();
  for (const p of places) {
    for (const t of p.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([t]) => t);
}

/**
 * 首次启动时导入数据包。
 * - 若库里只有未被修改过的示例数据（无打卡/评论/偏好，且每家只有初始版本），先清空示例数据。
 * - 否则保留现有数据，只补充数据包中不存在的条目。
 */
export function ensureDataPack(db: DatabaseSync) {
  const imported = db
    .prepare("SELECT value FROM meta WHERE key = 'datapack'")
    .get() as { value: string } | undefined;
  if (imported?.value === PACK_ID) return;
  if (!fs.existsSync(packDir())) {
    console.warn(`[datapack] 数据包目录不存在：${packDir()}`);
    return;
  }

  const admin = db
    .prepare("SELECT id, username FROM users WHERE role = 'admin' ORDER BY created_at LIMIT 1")
    .get() as { id: string; username: string } | undefined;

  const restaurantCount = count(db, "SELECT COUNT(*) c FROM restaurants");
  const untouched =
    count(db, "SELECT COUNT(*) c FROM checkins") === 0 &&
    count(db, "SELECT COUNT(*) c FROM comments") === 0 &&
    count(db, "SELECT COUNT(*) c FROM preferences") === 0 &&
    count(db, "SELECT COUNT(*) c FROM restaurant_revisions") === restaurantCount;

  const now = new Date().toISOString();
  db.exec("BEGIN");
  try {
    if (untouched) {
      db.exec("DELETE FROM restaurants");
      db.exec("DELETE FROM zones");
    }

    const insertZone = db.prepare(
      `INSERT OR IGNORE INTO zones (id, name, description, sort_order, default_selected, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    GROUPS.forEach((g, i) =>
      insertZone.run(g.id, g.name, g.description, i + 1, g.defaultSelected ? 1 : 0, now)
    );

    const insertRestaurant = db.prepare(
      `INSERT OR IGNORE INTO restaurants
        (id, zone_id, name, tags, note, kind, area, head_revision_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertRevision = db.prepare(
      `INSERT INTO restaurant_revisions
        (id, restaurant_id, parent_id, reverted_from_id, zone_id, name, tags, note, message, author_id, author_username, created_at)
       VALUES (?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertWindow = db.prepare(
      `INSERT OR IGNORE INTO windows (id, restaurant_id, name, floor_id, floor_label, tags, note, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const addRestaurant = (
      id: string,
      groupId: string,
      name: string,
      tags: string[],
      note: string,
      kind: "canteen" | "restaurant",
      area: string
    ) => {
      const exists = db.prepare("SELECT id FROM restaurants WHERE id = ?").get(id);
      if (exists) return false;
      const revId = crypto.randomBytes(6).toString("hex");
      const tagsJson = JSON.stringify(tags);
      insertRestaurant.run(id, groupId, name, tagsJson, note, kind, area, revId, now, now);
      insertRevision.run(
        revId,
        id,
        groupId,
        name,
        tagsJson,
        note,
        `init: 数据包 ${PACK_ID} 导入`,
        admin?.id ?? null,
        admin?.username ?? "system",
        now
      );
      return true;
    };

    for (const group of GROUPS) {
      for (const zoneId of group.packZoneIds) {
        const file = `${zoneId}.json`;
        if (!fs.existsSync(path.join(packDir(), file))) continue;
        const pack = readZone(file);
        const z = pack.zone;

        if (z.type === "canteen") {
          const created = addRestaurant(
            z.id,
            group.id,
            z.name,
            unionTags(pack.places),
            z.description,
            "canteen",
            z.name
          );
          if (!created) continue;
          const floorLabels = new Map(z.floors.map((f) => [f.id, f.label]));
          pack.places.forEach((p, i) =>
            insertWindow.run(
              p.id,
              z.id,
              p.name,
              p.floorId,
              p.floorId ? floorLabels.get(p.floorId) ?? "" : "",
              JSON.stringify(p.tags),
              p.note,
              i
            )
          );
        } else {
          for (const p of pack.places) {
            addRestaurant(p.id, group.id, p.name, p.tags, p.note, "restaurant", z.name);
          }
        }
      }
    }

    db.prepare(
      "INSERT INTO meta (key, value) VALUES ('datapack', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
    ).run(PACK_ID);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}
