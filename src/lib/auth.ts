import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getDb } from "./db";
import type { UserPublic, UserRole } from "./types";
import { getUserRoundDefaults } from "./user-defaults";

export const SESSION_COOKIE_NAME = "eat_session";
export const WEB_SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 天
export const WEB_SESSION_TTL_MS = WEB_SESSION_TTL_SECONDS * 1000;
/** 滑动续期最小写入间隔（1 小时），避免每次请求都写库 */
export const WEB_SESSION_RENEW_INTERVAL_MS = 60 * 60 * 1000;
const PRUNE_INTERVAL_MS = 10 * 60 * 1000; // 10 分钟定时清理一次过期 session

const SESSION_TOKEN_RE = /^[A-Za-z0-9_-]{32,128}$/;

let lastPruneAtMs = 0;

function hashSessionToken(token: string): string {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

export function verifyCredentials(
  username: string,
  token: string,
  db: DatabaseSync = getDb()
): UserPublic | null {
  const row = db
    .prepare(
      `SELECT id, username, role, region, created_at
       FROM users
       WHERE username = ? AND token = ?`
    )
    .get(username.trim(), token.trim()) as
    | {
        id: string;
        username: string;
        role: UserRole;
        region: string;
        created_at: string;
      }
    | undefined;

  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    role: row.role,
    region: row.region,
    createdAt: row.created_at,
    defaultConditions: getUserRoundDefaults(row.id, db),
  };
}

/**
 * 清理已过期的网页端 session。
 */
export function pruneExpiredWebSessions(
  db: DatabaseSync = getDb(),
  nowMs: number = Date.now()
): number {
  const now = new Date(nowMs).toISOString();
  const res = db
    .prepare("DELETE FROM web_sessions WHERE expires_at <= ?")
    .run(now);
  return Number(res.changes ?? 0);
}

function maybePruneExpiredWebSessions(
  db: DatabaseSync,
  nowMs: number = Date.now()
): void {
  if (nowMs - lastPruneAtMs < PRUNE_INTERVAL_MS) return;
  lastPruneAtMs = nowMs;
  pruneExpiredWebSessions(db, nowMs);
}

export interface CreatedWebSession {
  id: string;
  sessionToken: string;
  expiresAt: string;
}

/**
 * 为指定用户创建一个 7 天有效期的网页端 session。
 */
export function createWebSession(
  userId: string,
  db: DatabaseSync = getDb(),
  nowMs: number = Date.now()
): CreatedWebSession {
  maybePruneExpiredWebSessions(db, nowMs);
  const id = crypto.randomUUID();
  const sessionToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(sessionToken);
  const createdAt = new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + WEB_SESSION_TTL_MS).toISOString();

  db.prepare(
    `INSERT INTO web_sessions (id, user_id, token_hash, expires_at, created_at, last_used_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(id, userId, tokenHash, expiresAt, createdAt, createdAt);

  return { id, sessionToken, expiresAt };
}

export interface ResolvedWebSession {
  sessionId: string;
  sessionToken: string;
  user: UserPublic;
  expiresAt: string;
  renewed: boolean;
}

/**
 * 根据 Cookie 中的 sessionToken 解析并校验网页端 session。
 * - 已过期则立即删除并返回 null。
 * - 有效且距上次活跃超过滑动续期间隔，则自动顺延 7 天。
 */
export function resolveWebSession(
  rawToken: string,
  db: DatabaseSync = getDb(),
  nowMs: number = Date.now()
): ResolvedWebSession | null {
  maybePruneExpiredWebSessions(db, nowMs);
  const token = rawToken.trim();
  if (!SESSION_TOKEN_RE.test(token)) return null;

  const tokenHash = hashSessionToken(token);
  const row = db
    .prepare(
      `SELECT s.id as session_id, s.expires_at, s.last_used_at,
              u.id as user_id, u.username, u.role, u.region, u.created_at
       FROM web_sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as
    | {
        session_id: string;
        expires_at: string;
        last_used_at: string;
        user_id: string;
        username: string;
        role: UserRole;
        region: string;
        created_at: string;
      }
    | undefined;

  if (!row) return null;

  const expiresAtMs = Date.parse(row.expires_at);
  if (!Number.isFinite(expiresAtMs) || expiresAtMs <= nowMs) {
    db.prepare("DELETE FROM web_sessions WHERE id = ?").run(row.session_id);
    return null;
  }

  let expiresAt = row.expires_at;
  let renewed = false;
  const lastUsedMs = Date.parse(row.last_used_at);
  if (
    !Number.isFinite(lastUsedMs) ||
    nowMs - lastUsedMs >= WEB_SESSION_RENEW_INTERVAL_MS
  ) {
    const nowIso = new Date(nowMs).toISOString();
    expiresAt = new Date(nowMs + WEB_SESSION_TTL_MS).toISOString();
    db.prepare(
      "UPDATE web_sessions SET expires_at = ?, last_used_at = ? WHERE id = ?"
    ).run(expiresAt, nowIso, row.session_id);
    renewed = true;
  }

  return {
    sessionId: row.session_id,
    sessionToken: token,
    expiresAt,
    renewed,
    user: {
      id: row.user_id,
      username: row.username,
      role: row.role,
      region: row.region,
      createdAt: row.created_at,
      defaultConditions: getUserRoundDefaults(row.user_id, db),
    },
  };
}

/**
 * 撤销单条网页端 session（用于登出）。
 */
export function revokeWebSession(
  rawToken: string,
  db: DatabaseSync = getDb()
): boolean {
  const token = rawToken.trim();
  if (!SESSION_TOKEN_RE.test(token)) return false;
  const tokenHash = hashSessionToken(token);
  const res = db
    .prepare("DELETE FROM web_sessions WHERE token_hash = ?")
    .run(tokenHash);
  return Number(res.changes ?? 0) > 0;
}

/**
 * 撤销指定用户的全部网页端 session（如重置 Token 后）。
 */
export function revokeUserWebSessions(
  userId: string,
  db: DatabaseSync = getDb()
): number {
  const res = db
    .prepare("DELETE FROM web_sessions WHERE user_id = ?")
    .run(userId);
  return Number(res.changes ?? 0);
}

export async function getCurrentSession(): Promise<ResolvedWebSession | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!raw) return null;
  return resolveWebSession(raw);
}

export async function getCurrentUser(): Promise<UserPublic | null> {
  const session = await getCurrentSession();
  return session?.user ?? null;
}

export function attachSessionCookie(
  response: NextResponse,
  sessionToken: string,
  isHttps: boolean
) {
  response.cookies.set(SESSION_COOKIE_NAME, sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: WEB_SESSION_TTL_SECONDS,
  });
}

export function clearSessionCookie(response: NextResponse) {
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export async function requireUser(): Promise<
  | { user: UserPublic; session: ResolvedWebSession; error: null }
  | { user: null; session: null; error: NextResponse }
> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const session = raw ? resolveWebSession(raw) : null;
  if (!session) {
    const res = NextResponse.json(
      { error: "登录已过期或未登录，请重新登录" },
      { status: 401 }
    );
    if (raw) {
      clearSessionCookie(res);
    }
    return { user: null, session: null, error: res };
  }
  return { user: session.user, session, error: null };
}

export async function requireAdmin(): Promise<
  | { user: UserPublic; session: ResolvedWebSession; error: null }
  | { user: null; session: null; error: NextResponse }
> {
  const result = await requireUser();
  if (result.error) return result;
  if (result.user.role !== "admin") {
    return {
      user: null,
      session: null,
      error: NextResponse.json({ error: "仅管理员可操作" }, { status: 403 }),
    };
  }
  return result;
}
