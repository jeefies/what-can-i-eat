import { DatabaseSync } from "node:sqlite";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const globalForDb = globalThis as unknown as {
  __eatDb?: DatabaseSync;
};

function getDbPath(): string {
  const custom = process.env.EAT_DB_PATH;
  if (custom) return path.resolve(custom);
  return path.join(process.cwd(), "data", "eat.db");
}

function initSchema(db: DatabaseSync) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      token TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'user')),
      region TEXT NOT NULL DEFAULT '未设置',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS zones (
      id TEXT PRIMARY KEY,
      name TEXT UNIQUE NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS restaurants (
      id TEXT PRIMARY KEY,
      zone_id TEXT NOT NULL REFERENCES zones(id) ON DELETE RESTRICT,
      name TEXT NOT NULL,
      tags TEXT NOT NULL DEFAULT '[]',
      note TEXT NOT NULL DEFAULT '',
      head_revision_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS restaurant_revisions (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      parent_id TEXT,
      reverted_from_id TEXT,
      zone_id TEXT NOT NULL,
      name TEXT NOT NULL,
      tags TEXT NOT NULL DEFAULT '[]',
      note TEXT NOT NULL DEFAULT '',
      message TEXT NOT NULL,
      author_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      author_username TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS preferences (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK(type IN ('favorite', 'blacklist')),
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, restaurant_id, type)
    );

    CREATE TABLE IF NOT EXISTS checkins (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      room_code TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS comments (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rooms (
      code TEXT PRIMARY KEY,
      host_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK(status IN ('open', 'drawn', 'closed')) DEFAULT 'open',
      result_restaurant_id TEXT REFERENCES restaurants(id) ON DELETE SET NULL,
      result_reason TEXT,
      draw_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS room_members (
      room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      excluded_zone_ids TEXT NOT NULL DEFAULT '[]',
      excluded_restaurant_ids TEXT NOT NULL DEFAULT '[]',
      excluded_tags TEXT NOT NULL DEFAULT '[]',
      ready INTEGER NOT NULL DEFAULT 0,
      joined_at TEXT NOT NULL,
      PRIMARY KEY (room_code, user_id)
    );

    CREATE INDEX IF NOT EXISTS idx_restaurants_zone ON restaurants(zone_id);
    CREATE INDEX IF NOT EXISTS idx_revisions_restaurant ON restaurant_revisions(restaurant_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_checkins_restaurant ON checkins(restaurant_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_checkins_user ON checkins(user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_comments_restaurant ON comments(restaurant_id, created_at);
  `);
}

function seedIfEmpty(db: DatabaseSync) {
  const row = db.prepare("SELECT COUNT(*) as count FROM users").get() as {
    count: number;
  };
  if (row.count > 0) return;

  const now = new Date().toISOString();
  const adminId = crypto.randomUUID();
  const adminToken = process.env.EAT_ADMIN_TOKEN || "admin-eat-2026";

  db.prepare(
    `INSERT INTO users (id, username, token, role, region, created_at)
     VALUES (?, ?, ?, 'admin', ?, ?)`
  ).run(adminId, "admin", adminToken, "未设置", now);

  const starterZones = [
    { name: "校内东区", description: "东区食堂与教学楼周边", sortOrder: 1 },
    { name: "校内西区", description: "西区食堂与宿舍区", sortOrder: 2 },
    { name: "南门小吃街", description: "出校门步行可达的小馆子", sortOrder: 3 },
    { name: "校外商圈", description: "时间充裕或聚餐去处", sortOrder: 4 },
  ];

  const zoneIds: Record<string, string> = {};
  const insertZone = db.prepare(
    `INSERT INTO zones (id, name, description, sort_order, created_at)
     VALUES (?, ?, ?, ?, ?)`
  );
  for (const z of starterZones) {
    const id = crypto.randomUUID();
    zoneIds[z.name] = id;
    insertZone.run(id, z.name, z.description, z.sortOrder, now);
  }

  const starterRestaurants = [
    {
      zone: "校内东区",
      name: "第一食堂",
      tags: ["食堂", "实惠", "快速"],
      note: "下课赶时间首选，二楼窗口选择多",
    },
    {
      zone: "校内西区",
      name: "第二食堂",
      tags: ["食堂", "面食", "清淡"],
      note: "面档和自选菜稳定发挥",
    },
    {
      zone: "南门小吃街",
      name: "KFC（南门）",
      tags: ["快餐", "炸鸡", "KFC"],
      note: "疯狂星期四重点关注对象",
    },
    {
      zone: "南门小吃街",
      name: "张亮麻辣烫",
      tags: ["重口", "辣", "热汤"],
      note: "冷天很舒服，麻酱可以多加",
    },
    {
      zone: "南门小吃街",
      name: "黄焖鸡米饭",
      tags: ["米饭", "热菜", "快速"],
      note: "经典兜底，微辣就很下饭",
    },
    {
      zone: "校外商圈",
      name: "萨莉亚",
      tags: ["西餐", "聚餐", "实惠"],
      note: "下课人多一起吃性价比高",
    },
  ];

  const insertRestaurant = db.prepare(
    `INSERT INTO restaurants (id, zone_id, name, tags, note, head_revision_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertRevision = db.prepare(
    `INSERT INTO restaurant_revisions
      (id, restaurant_id, parent_id, reverted_from_id, zone_id, name, tags, note, message, author_id, author_username, created_at)
     VALUES (?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  for (const r of starterRestaurants) {
    const restaurantId = crypto.randomUUID();
    const revId = crypto.randomBytes(6).toString("hex");
    const zoneId = zoneIds[r.zone];
    const tagsJson = JSON.stringify(r.tags);

    insertRestaurant.run(
      restaurantId,
      zoneId,
      r.name,
      tagsJson,
      r.note,
      revId,
      now,
      now
    );
    insertRevision.run(
      revId,
      restaurantId,
      zoneId,
      r.name,
      tagsJson,
      r.note,
      "init: 初始示例餐厅",
      adminId,
      "admin",
      now
    );
  }
}

export function getDb(): DatabaseSync {
  if (!globalForDb.__eatDb) {
    const dbPath = getDbPath();
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    const db = new DatabaseSync(dbPath);
    initSchema(db);
    seedIfEmpty(db);
    globalForDb.__eatDb = db;
  }
  return globalForDb.__eatDb;
}

export function generateToken(length = 18): string {
  return crypto.randomBytes(length).toString("base64url").slice(0, length);
}

export function generateRevisionId(): string {
  return crypto.randomBytes(6).toString("hex");
}

export function generateRoomCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 4; i++) {
    code += chars[crypto.randomInt(0, chars.length)];
  }
  return code;
}

export function safeParseStringArray(raw: unknown): string[] {
  if (typeof raw !== "string") return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed
        .filter((x): x is string => typeof x === "string")
        .map((x) => x.trim())
        .filter(Boolean);
    }
  } catch {
    // ignore malformed json
  }
  return [];
}
