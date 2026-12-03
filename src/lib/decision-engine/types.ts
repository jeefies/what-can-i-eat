import type { Restaurant } from "../types";

export interface DecisionContext {
  /** Decision mode: single user or multiplayer room */
  mode: "solo" | "room";
  /** Participating user IDs (length 1 for solo, >= 1 for room) */
  participantUserIds: string[];
  /** Candidate pool AFTER applying all exclusions (zones, tags, personal blacklists, round excludes) */
  candidates: Restaurant[];
  /** Current timestamp — allows day-of-week / meal-time rules (e.g., Issue #1 Crazy Thursday KFC) */
  now: Date;
}

export interface DecisionResult {
  picked: Restaurant;
  strategyId: string;
  /** Short human-readable explanation shown on the decision card */
  reason: string;
}

export interface DecisionStrategy {
  id: string;
  name: string;
  description: string;
  decide(ctx: DecisionContext): DecisionResult;
}
