import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { createWebSession, type CreatedWebSession } from "./auth";
import { isValidTicketFormat, sha256Hex } from "./bot-auth";
import { BotApiError } from "./bot-http";
import { getDb, withImmediateTransaction } from "./db";
import type { UserPublic, UserRole } from "./types";
import { getUserRoundDefaults } from "./user-defaults";

export const WEB_LOGIN_TICKET_TTL_MS = 2 * 60 * 1000; // 2 分钟
const SAFE_REDIRECT_RE = /^\/(?:room\/[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4})?$/;

export function sanitizeWebLoginRedirect(raw: unknown): string {
  if (raw === undefined || raw === null || raw === "") {
    return "/";
  }
  if (typeof raw !== "string") {
    throw new BotApiError(400, "INVALID_REQUEST", "redirect 必须为字符串");
  }
  const trimmed = raw.trim();
  if (!trimmed) return "/";
  const normalized = trimmed.startsWith("/room/")
    ? `/room/${trimmed.slice("/room/".length).toUpperCase()}`
    : trimmed;
  if (!SAFE_REDIRECT_RE.test(normalized)) {
    throw new BotApiError(
      400,
      "INVALID_REQUEST",
      "redirect 仅支持首页 / 或房间路径 /room/XXXX"
    );
  }
  return normalized;
}

export function pruneExpiredWebLoginTickets(
  db: DatabaseSync = getDb(),
  nowMs: number = Date.now()
): number {
  const cutoff = new Date(nowMs).toISOString();
  const res = db
    .prepare("DELETE FROM bot_web_login_tickets WHERE expires_at <= ?")
    .run(cutoff);
  return Number(res.changes ?? 0);
}

export function createWebLoginTicketInTx(
  db: DatabaseSync,
  userId: string,
  origin: string,
  redirectPath = "/",
  nowMs: number = Date.now()
): { loginUrl: string; expiresAt: string } {
  const safeRedirect = sanitizeWebLoginRedirect(redirectPath);
  pruneExpiredWebLoginTickets(db, nowMs);

  const ticket = crypto.randomBytes(32).toString("base64url");
  const ticketHash = sha256Hex(ticket);
  const id = crypto.randomUUID();
  const createdAt = new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + WEB_LOGIN_TICKET_TTL_MS).toISOString();

  db.prepare(
    `INSERT INTO bot_web_login_tickets
      (id, ticket_hash, user_id, redirect_path, expires_at, consumed_at, created_at)
     VALUES (?, ?, ?, ?, ?, NULL, ?)`
  ).run(id, ticketHash, userId, safeRedirect, expiresAt, createdAt);

  return {
    loginUrl: `${origin.replace(/\/+$/, "")}/bot/login/${ticket}`,
    expiresAt,
  };
}

export type WebLoginTicketStatus = "valid" | "used" | "expired" | "invalid";

/**
 * 只读检查一次性登录票据状态，绝不消耗票据（防止 QQ 链接预览误消费）。
 */
export function getWebLoginTicketStatus(
  ticket: string,
  db: DatabaseSync = getDb(),
  nowMs: number = Date.now()
): WebLoginTicketStatus {
  if (!isValidTicketFormat(ticket)) return "invalid";
  const ticketHash = sha256Hex(ticket);
  const row = db
    .prepare(
      `SELECT expires_at, consumed_at
       FROM bot_web_login_tickets
       WHERE ticket_hash = ?`
    )
    .get(ticketHash) as
    | { expires_at: string; consumed_at: string | null }
    | undefined;

  if (!row) return "invalid";
  if (row.consumed_at !== null) return "used";
  const expiresAtMs = Date.parse(row.expires_at);
  if (!Number.isFinite(expiresAtMs) || expiresAtMs <= nowMs) return "expired";
  return "valid";
}

export type ConsumeWebLoginTicketResult =
  | {
      ok: true;
      user: UserPublic;
      session: CreatedWebSession;
      redirectPath: string;
    }
  | {
      ok: false;
      reason: "invalid" | "used" | "expired";
      httpStatus: number;
      message: string;
    };

/**
 * 在 IMMEDIATE 事务中原子消费一次性免密登录票据，并签发 7 天滑动网页 session。
 */
export function consumeWebLoginTicket(
  ticket: string,
  db: DatabaseSync = getDb(),
  nowMs: number = Date.now()
): ConsumeWebLoginTicketResult {
  if (!isValidTicketFormat(ticket)) {
    return {
      ok: false,
      reason: "invalid",
      httpStatus: 400,
      message: "登录链接无效，请回到 QQ 私聊机器人重新发送 /web。",
    };
  }

  const ticketHash = sha256Hex(ticket);
  const nowIso = new Date(nowMs).toISOString();

  return withImmediateTransaction(db, () => {
    const row = db
      .prepare(
        `SELECT t.id as ticket_id, t.redirect_path, t.expires_at, t.consumed_at,
                u.id as user_id, u.username, u.role, u.region, u.created_at
         FROM bot_web_login_tickets t
         JOIN users u ON u.id = t.user_id
         WHERE t.ticket_hash = ?`
      )
      .get(ticketHash) as
      | {
          ticket_id: string;
          redirect_path: string;
          expires_at: string;
          consumed_at: string | null;
          user_id: string;
          username: string;
          role: UserRole;
          region: string;
          created_at: string;
        }
      | undefined;

    if (!row) {
      return {
        ok: false,
        reason: "invalid" as const,
        httpStatus: 400,
        message: "登录链接无效或已失效，请回到 QQ 私聊机器人重新发送 /web。",
      };
    }

    if (row.consumed_at !== null) {
      return {
        ok: false,
        reason: "used" as const,
        httpStatus: 409,
        message: "该登录链接已被使用，请回到 QQ 私聊机器人重新发送 /web。",
      };
    }

    const expiresAtMs = Date.parse(row.expires_at);
    if (!Number.isFinite(expiresAtMs) || expiresAtMs <= nowMs) {
      return {
        ok: false,
        reason: "expired" as const,
        httpStatus: 410,
        message: "该登录链接已过期（2 分钟有效），请回到 QQ 私聊机器人重新发送 /web。",
      };
    }

    const updated = db
      .prepare(
        `UPDATE bot_web_login_tickets
         SET consumed_at = ?
         WHERE id = ? AND consumed_at IS NULL AND expires_at > ?`
      )
      .run(nowIso, row.ticket_id, nowIso);

    if (Number(updated.changes ?? 0) !== 1) {
      return {
        ok: false,
        reason: "used" as const,
        httpStatus: 409,
        message: "该登录链接已被使用，请回到 QQ 私聊机器人重新发送 /web。",
      };
    }

    const session = createWebSession(row.user_id, db, nowMs);
    const user: UserPublic = {
      id: row.user_id,
      username: row.username,
      role: row.role,
      region: row.region,
      createdAt: row.created_at,
      defaultConditions: getUserRoundDefaults(row.user_id, db),
    };

    return {
      ok: true as const,
      user,
      session,
      redirectPath: row.redirect_path || "/",
    };
  });
}
