import { NextRequest } from "next/server";
import {
  authenticateBotToken,
  resolvePublicOrigin,
  verifyBotSecret,
} from "@/lib/bot-auth";
import {
  botErrorResponse,
  botJson,
  checkBotRateLimit,
  checkIdempotencyInTx,
  hashRequestBody,
  parseIdempotencyKey,
  parseStrictJsonObject,
  saveIdempotencyInTx,
} from "@/lib/bot-http";
import {
  createWebLoginTicketInTx,
  sanitizeWebLoginRedirect,
} from "@/lib/bot-web-login";
import { getDb, withImmediateTransaction } from "@/lib/db";

const PATH = "/api/bot/v1/web-login";

export async function POST(req: NextRequest) {
  try {
    const clientId = verifyBotSecret(req);
    const auth = authenticateBotToken(req);
    checkBotRateLimit("auth", auth.user.id);

    const idempotencyKey = parseIdempotencyKey(req);
    const body = await parseStrictJsonObject(req, ["redirect"]);
    const redirectPath = sanitizeWebLoginRedirect(body.redirect);
    const requestHash = hashRequestBody({ redirect: redirectPath });
    const origin = resolvePublicOrigin(req);

    const db = getDb();
    const outcome = withImmediateTransaction(db, () => {
      const idemParams = {
        clientId,
        userScope: auth.user.id,
        idempotencyKey,
        method: "POST",
        path: PATH,
        requestHash,
      };
      const hit = checkIdempotencyInTx(db, idemParams);
      if (hit) {
        return { statusCode: hit.statusCode, payload: hit.responseBody };
      }

      const payload = createWebLoginTicketInTx(
        db,
        auth.user.id,
        origin,
        redirectPath
      );
      saveIdempotencyInTx(db, {
        ...idemParams,
        statusCode: 201,
        responseBody: payload,
      });
      return { statusCode: 201, payload };
    });

    return botJson(outcome.payload, outcome.statusCode);
  } catch (err) {
    return botErrorResponse(err);
  }
}
