import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createWebSession,
  pruneExpiredWebSessions,
  resolveWebSession,
  revokeUserWebSessions,
  revokeWebSession,
  WEB_SESSION_RENEW_INTERVAL_MS,
  WEB_SESSION_TTL_MS,
} from "./auth";
import {
  consumeWebLoginTicket,
  createWebLoginTicketInTx,
  getWebLoginTicketStatus,
  sanitizeWebLoginRedirect,
  WEB_LOGIN_TICKET_TTL_MS,
} from "./bot-web-login";
import { getDb, withImmediateTransaction } from "./db";

function withTempDb(fn: (ctx: { userId: string; db: ReturnType<typeof getDb> }) => void) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "eat-session-test-"));
  const prevPath = process.env.EAT_DB_PATH;
  const g = globalThis as unknown as { __eatDb?: ReturnType<typeof getDb> };
  const prevDb = g.__eatDb;
  g.__eatDb = undefined;
  process.env.EAT_DB_PATH = path.join(dir, "test.db");

  let db: ReturnType<typeof getDb> | undefined;
  try {
    db = getDb();
    const admin = db
      .prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1")
      .get() as { id: string };
    fn({ userId: admin.id, db });
  } finally {
    try {
      db?.close();
    } catch {
      // ignore
    }
    g.__eatDb = prevDb;
    if (prevPath === undefined) {
      delete process.env.EAT_DB_PATH;
    } else {
      process.env.EAT_DB_PATH = prevPath;
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test("web session: 7-day TTL, sliding renewal, expiration cleanup, and revocation", () => {
  withTempDb(({ userId, db }) => {
    const t0 = Date.parse("2026-12-23T00:00:00.000Z");
    const created = createWebSession(userId, db, t0);
    assert.equal(
      Date.parse(created.expiresAt) - t0,
      WEB_SESSION_TTL_MS,
      "initial expiry should be 7 days"
    );

    // Within renew interval (30 min): valid, not renewed
    const t1 = t0 + 30 * 60 * 1000;
    const s1 = resolveWebSession(created.sessionToken, db, t1);
    assert.ok(s1);
    assert.equal(s1.user.id, userId);
    assert.equal(s1.renewed, false);
    assert.equal(s1.expiresAt, created.expiresAt);

    // After 3 days (> renew interval): valid and slidingly extended to t2 + 7d
    const t2 = t0 + 3 * 24 * 60 * 60 * 1000;
    assert.ok(t2 - t0 >= WEB_SESSION_RENEW_INTERVAL_MS);
    const s2 = resolveWebSession(created.sessionToken, db, t2);
    assert.ok(s2);
    assert.equal(s2.renewed, true);
    assert.equal(Date.parse(s2.expiresAt), t2 + WEB_SESSION_TTL_MS);

    // 6 days after t2 (9 days after t0): still valid thanks to sliding renewal!
    const t3 = t2 + 6 * 24 * 60 * 60 * 1000;
    const s3 = resolveWebSession(created.sessionToken, db, t3);
    assert.ok(s3);
    assert.equal(s3.renewed, true);

    // 7 days + 1ms after t3: expired -> returns null and deletes row
    const t4 = t3 + WEB_SESSION_TTL_MS + 1;
    const s4 = resolveWebSession(created.sessionToken, db, t4);
    assert.equal(s4, null);
    const remaining = db
      .prepare("SELECT COUNT(*) as c FROM web_sessions WHERE id = ?")
      .get(created.id) as { c: number };
    assert.equal(remaining.c, 0);

    // Prune expired sessions while keeping active session
    const oldSession = createWebSession(userId, db, t0);
    const freshSession = createWebSession(userId, db, t4);
    const pruned = pruneExpiredWebSessions(db, t4);
    assert.equal(pruned, 1);
    assert.equal(resolveWebSession(oldSession.sessionToken, db, t4), null);
    assert.ok(resolveWebSession(freshSession.sessionToken, db, t4));

    // Revoke single session (logout)
    assert.equal(revokeWebSession(freshSession.sessionToken, db), true);
    assert.equal(resolveWebSession(freshSession.sessionToken, db, t4), null);

    // Revoke all sessions for a user (token reset)
    const a = createWebSession(userId, db, t4);
    const b = createWebSession(userId, db, t4);
    assert.equal(revokeUserWebSessions(userId, db), 2);
    assert.equal(resolveWebSession(a.sessionToken, db, t4), null);
    assert.equal(resolveWebSession(b.sessionToken, db, t4), null);
  });
});

test("bot web-login ticket: safe redirect validation, non-consuming preview, one-time consumption, expiry", () => {
  withTempDb(({ userId, db }) => {
    assert.equal(sanitizeWebLoginRedirect(undefined), "/");
    assert.equal(sanitizeWebLoginRedirect(""), "/");
    assert.equal(sanitizeWebLoginRedirect("/"), "/");
    assert.equal(sanitizeWebLoginRedirect("/room/ab23"), "/room/AB23");
    assert.throws(() => sanitizeWebLoginRedirect("https://evil.example/"));
    assert.throws(() => sanitizeWebLoginRedirect("//evil.example/"));
    assert.throws(() => sanitizeWebLoginRedirect("/admin"));
    assert.throws(() => sanitizeWebLoginRedirect("/room/INVALID"));

    const t0 = Date.parse("2026-12-23T01:00:00.000Z");
    const issued = withImmediateTransaction(db, () =>
      createWebLoginTicketInTx(
        db,
        userId,
        "https://eat.jeefy.top",
        "/room/ab23",
        t0
      )
    );
    assert.match(
      issued.loginUrl,
      /^https:\/\/eat\.jeefy\.top\/bot\/login\/[A-Za-z0-9_-]{32,128}$/
    );
    assert.equal(Date.parse(issued.expiresAt) - t0, WEB_LOGIN_TICKET_TTL_MS);

    const ticket = issued.loginUrl.split("/").pop()!;

    // Raw ticket is NOT stored in DB
    const rawMatch = db
      .prepare("SELECT id FROM bot_web_login_tickets WHERE ticket_hash = ?")
      .get(ticket);
    assert.equal(rawMatch, undefined);

    // Repeated GET previews do NOT consume the ticket
    assert.equal(getWebLoginTicketStatus(ticket, db, t0 + 1000), "valid");
    assert.equal(getWebLoginTicketStatus(ticket, db, t0 + 2000), "valid");

    // First POST consumes ticket and creates a valid 7-day web session
    const first = consumeWebLoginTicket(ticket, db, t0 + 5000);
    assert.equal(first.ok, true);
    if (first.ok) {
      assert.equal(first.user.id, userId);
      assert.equal(first.redirectPath, "/room/AB23");
      const resolved = resolveWebSession(
        first.session.sessionToken,
        db,
        t0 + 6000
      );
      assert.ok(resolved);
      assert.equal(resolved.user.id, userId);
    }

    // Second POST fails as already used
    assert.equal(getWebLoginTicketStatus(ticket, db, t0 + 6000), "used");
    const second = consumeWebLoginTicket(ticket, db, t0 + 6000);
    assert.equal(second.ok, false);
    if (!second.ok) {
      assert.equal(second.reason, "used");
      assert.equal(second.httpStatus, 409);
    }

    // Expired ticket fails with 410
    const expiring = withImmediateTransaction(db, () =>
      createWebLoginTicketInTx(db, userId, "https://eat.jeefy.top", "/", t0)
    );
    const expTicket = expiring.loginUrl.split("/").pop()!;
    const afterExpiry = t0 + WEB_LOGIN_TICKET_TTL_MS + 1;
    assert.equal(getWebLoginTicketStatus(expTicket, db, afterExpiry), "expired");
    const expResult = consumeWebLoginTicket(expTicket, db, afterExpiry);
    assert.equal(expResult.ok, false);
    if (!expResult.ok) {
      assert.equal(expResult.reason, "expired");
      assert.equal(expResult.httpStatus, 410);
    }

    // Invalid ticket fails with 400
    assert.equal(getWebLoginTicketStatus("bad", db, t0), "invalid");
    const invResult = consumeWebLoginTicket("bad", db, t0);
    assert.equal(invResult.ok, false);
    if (!invResult.ok) {
      assert.equal(invResult.reason, "invalid");
      assert.equal(invResult.httpStatus, 400);
    }
  });
});
