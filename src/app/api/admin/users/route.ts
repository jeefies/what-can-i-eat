import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { generateToken, getDb } from "@/lib/db";
import type { UserRole, UserWithToken } from "@/lib/types";

export async function GET() {
  const { error } = await requireAdmin();
  if (error) return error;

  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, username, token, role, region, created_at
       FROM users
       ORDER BY CASE WHEN role = 'admin' THEN 0 ELSE 1 END, created_at ASC`
    )
    .all() as Array<{
    id: string;
    username: string;
    token: string;
    role: UserRole;
    region: string;
    created_at: string;
  }>;

  const users: UserWithToken[] = rows.map((r) => ({
    id: r.id,
    username: r.username,
    token: r.token,
    role: r.role,
    region: r.region,
    createdAt: r.created_at,
  }));

  return NextResponse.json({ users });
}

export async function POST(req: NextRequest) {
  const { error } = await requireAdmin();
  if (error) return error;

  let body: { username?: string; token?: string; role?: UserRole; region?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求格式错误" }, { status: 400 });
  }

  const username = (body.username ?? "").trim();
  if (!username || username.length > 32) {
    return NextResponse.json(
      { error: "用户名不能为空且不超过 32 字符" },
      { status: 400 }
    );
  }

  const role: UserRole = body.role === "admin" ? "admin" : "user";
  const token = (body.token ?? "").trim() || generateToken(18);
  const region = (body.region ?? "").trim().slice(0, 20) || "未设置";
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  const db = getDb();
  try {
    db.prepare(
      `INSERT INTO users (id, username, token, role, region, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(id, username, token, role, region, now);
  } catch {
    return NextResponse.json({ error: "该用户名已存在" }, { status: 409 });
  }

  return NextResponse.json(
    {
      user: {
        id,
        username,
        token,
        role,
        region,
        createdAt: now,
      },
    },
    { status: 201 }
  );
}
