import crypto from "node:crypto";
import {
  DEFAULT_PARAMS,
  type DrawInput,
  type DrawOutput,
  type EngineParams,
  type EngineUnit,
  type EngineWindow,
  type MealRecord,
  type Participant,
  type RelaxLevel,
} from "./types";

export class NoCandidatesError extends Error {
  constructor() {
    super("NO_CANDIDATES");
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** 北京时间日期 YYYY-MM-DD */
export function beijingDate(d: Date): string {
  return new Date(d.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** 北京时间是否周四 */
export function isBeijingThursday(d: Date): boolean {
  return new Date(d.getTime() + 8 * 60 * 60 * 1000).getUTCDay() === 4;
}

/** 日历日差（b - a），日期均为 YYYY-MM-DD */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / DAY_MS);
}

/** 近期系数 R：当天 0.7，1–2 天 0.8，3–6 天 0.9，其余 1 */
export function recencyFactor(days: number): number {
  if (days <= 0) return 0.7;
  if (days <= 2) return 0.8;
  if (days <= 6) return 0.9;
  return 1;
}

function ageWeight(days: number): number {
  if (days <= 30) return 1.0;
  if (days <= 90) return 0.8;
  if (days <= 180) return 0.6;
  return 0.4;
}

/** 基础评分 A：一年内最近 5 条评分的时间加权平均，没有返回 null */
export function historyAverage(
  records: MealRecord[],
  windowId: string,
  today: string
): number | null {
  const rated = records
    .filter(
      (r) =>
        r.rating !== null && (r.windowId === windowId || r.windowId === null)
    )
    .map((r) => ({ days: Math.max(0, daysBetween(r.date, today)), rating: r.rating as number }))
    .filter((r) => r.days <= 365)
    .sort((a, b) => a.days - b.days)
    .slice(0, 5);
  if (rated.length === 0) return null;
  let num = 0;
  let den = 0;
  for (const r of rated) {
    const w = ageWeight(r.days);
    num += w * r.rating;
    den += w;
  }
  return num / den;
}

function matchesToken(
  token: string,
  win: EngineWindow,
  unit: EngineUnit
): boolean {
  return (
    win.tags.includes(token) ||
    win.id === token ||
    unit.id === token ||
    (win.floorId !== null && win.floorId === token)
  );
}

/** 想吃命中：「辣」= 带「辣」标签 */
export function likeHit(win: EngineWindow, unit: EngineUnit, likes: string[]) {
  return likes.some((t) => matchesToken(t, win, unit));
}

/** 不吃命中：「辣」= 没有「不辣」标签（辣度三态规则） */
export function dislikeHit(
  win: EngineWindow,
  unit: EngineUnit,
  dislikes: string[]
) {
  return dislikes.some((t) =>
    t === "辣" ? !win.tags.includes("不辣") : matchesToken(t, win, unit)
  );
}

interface Personal {
  b: number;
  liked: boolean;
}

function personalScore(
  p: Participant,
  unit: EngineUnit,
  relax: RelaxLevel,
  today: string,
  params: EngineParams
): Personal | null {
  const meals = p.meals[unit.id] ?? [];
  const explored = meals.length > 0;
  let explore = 1;
  if (p.noExplore && !explored) {
    if (relax < 1) return null;
    explore = params.exploreRelaxFactor;
  }

  let best: number | null = null;
  let liked = false;
  for (const win of unit.windows) {
    const like = likeHit(win, unit, p.likes);
    let b = historyAverage(meals, win.id, today) ?? params.defaultRating;
    b *= explore;
    if (dislikeHit(win, unit, p.dislikes) && !like) {
      if (relax < 2) continue;
      b *= params.dislikeRelaxFactor;
    }
    if (best === null || b > best) best = b;
    liked = liked || like;
  }
  if (best === null) return null;

  if (meals.length > 0) {
    const last = meals.reduce((m, r) => (r.date > m ? r.date : m), meals[0].date);
    best *= recencyFactor(daysBetween(last, today));
  }
  return { b: best, liked };
}

/** 多人合成：不对称加权软最小值 */
export function combineScores(bs: number[], params: EngineParams): number {
  if (bs.length === 1) return bs[0];
  const sorted = [...bs].sort((a, b) => a - b);
  const n = sorted.length;
  const med =
    n % 2 === 1 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
  let num = 0;
  let den = 0;
  for (const b of bs) {
    const a = 1 / (1 + ((b - med) / 2) ** 2);
    const w = Math.max(b > med ? 0.2 : 0.6, a);
    num += w * Math.exp(-params.beta * b);
    den += w;
  }
  return -Math.log(num / den) / params.beta;
}

interface Candidate {
  unit: EngineUnit;
  g: number;
  n: number;
}

function computeCandidates(
  input: DrawInput,
  relax: RelaxLevel,
  params: EngineParams
): Candidate[] {
  const today = beijingDate(input.now);
  const groups = new Set(input.groupIds);
  const out: Candidate[] = [];
  for (const unit of input.units) {
    if (!groups.has(unit.groupId)) continue;
    const scores: Personal[] = [];
    let ok = true;
    for (const p of input.participants) {
      const s = personalScore(p, unit, relax, today, params);
      if (!s) {
        ok = false;
        break;
      }
      scores.push(s);
    }
    if (!ok || scores.length === 0) continue;
    out.push({
      unit,
      g: combineScores(scores.map((s) => s.b), params),
      n: scores.filter((s) => s.liked).length,
    });
  }
  return out;
}

function defaultRng(): number {
  return crypto.randomInt(0, 2 ** 47) / 2 ** 47;
}

function gumbel(rng: () => number): number {
  const u = Math.min(Math.max(rng(), 1e-12), 1 - 1e-12);
  return -Math.log(-Math.log(u));
}

function weightedPick<T>(items: T[], weights: number[], rng: () => number): T {
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rng() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r < 0) return items[i];
  }
  return items[items.length - 1];
}

function checkThursdayKfc(
  input: DrawInput,
  drawn: Set<string>,
  rng: () => number,
  params: EngineParams
): DrawOutput | null {
  if (
    input.kfcUnitId &&
    isBeijingThursday(input.now) &&
    !drawn.has(input.kfcUnitId) &&
    input.units.some((u) => u.id === input.kfcUnitId) &&
    rng() < params.kfcProbability
  ) {
    return {
      unitId: input.kfcUnitId,
      groupId: null,
      egg: "kfc",
      exhausted: false,
      relaxLevel: 0,
      relaxNotes: [],
      likeCount: 0,
      reason: "疯狂星期四！",
    };
  }
  return null;
}

function resolveGlobalPool(input: DrawInput, params: EngineParams) {
  let relax: RelaxLevel = 0;
  let all: Candidate[] = [];
  for (const level of [0, 1, 2] as RelaxLevel[]) {
    all = computeCandidates(input, level, params);
    relax = level;
    if (all.length > 0) break;
  }
  if (all.length === 0) throw new NoCandidatesError();

  const relaxNotes: string[] = [];
  if (relax >= 1 && input.participants.some((p) => p.noExplore)) {
    relaxNotes.push("没有合适的熟店，已放宽「禁止探索」");
  }
  if (relax >= 2) {
    relaxNotes.push("没有共同候选，已忽略部分「不吃」（相关店大幅降权）");
  }
  return { all, relax, relaxNotes };
}

function pickFirstStageGroup(scope: Candidate[], rng: () => number): string {
  const byGroup = new Map<string, Candidate[]>();
  for (const c of scope) {
    const list = byGroup.get(c.unit.groupId) ?? [];
    list.push(c);
    byGroup.set(c.unit.groupId, list);
  }
  const hitGroups = [...byGroup.entries()].filter(([, list]) =>
    list.some((c) => c.n > 0)
  );
  const live = hitGroups.length > 0 ? hitGroups : [...byGroup.entries()];
  const weights = live.map(([, list]) =>
    hitGroups.length > 0 ? Math.max(...list.map((c) => c.n)) : 1
  );
  return weightedPick(live, weights, rng)[0];
}

export interface GroupStageOutput {
  groupId: string;
  egg: DrawOutput | null;
  relaxLevel: RelaxLevel;
  relaxNotes: string[];
  candidateCount: number;
}

/** 仅执行第一阶段：先抽大区域（若命中周四 KFC 彩蛋则直接返回 egg） */
export function drawGroup(
  input: DrawInput,
  params: EngineParams = DEFAULT_PARAMS
): GroupStageOutput {
  const rng = input.rng ?? defaultRng;
  const egg = checkThursdayKfc(input, new Set(input.drawnIds), rng, params);
  if (egg) {
    return {
      groupId: egg.groupId ?? "",
      egg,
      relaxLevel: 0,
      relaxNotes: [],
      candidateCount: 1,
    };
  }
  const { all, relax, relaxNotes } = resolveGlobalPool(input, params);
  const groupId = pickFirstStageGroup(all, rng);
  return {
    groupId,
    egg: null,
    relaxLevel: relax,
    relaxNotes,
    candidateCount: all.filter((c) => c.unit.groupId === groupId).length,
  };
}

/**
 * 抽取一次。重抽 = 传入 drawnIds 与 lockedGroupId 再次调用（Gumbel-Max 等价于无放回加权抽样）。
 */
export function draw(
  input: DrawInput,
  params: EngineParams = DEFAULT_PARAMS
): DrawOutput {
  const rng = input.rng ?? defaultRng;
  const drawn = new Set(input.drawnIds);

  // 周四彩蛋：每次先掷 1/3，一轮里最多出现一次
  const egg = checkThursdayKfc(input, drawn, rng, params);
  if (egg) return egg;

  // 放宽级别全局统一：取最小的、至少一个大区域有候选的级别
  const { all, relax, relaxNotes } = resolveGlobalPool(input, params);

  // 锁定的大区域如果已不在候选里（比如条件变了），就忽略锁定
  const locked =
    input.lockedGroupId &&
    all.some((c) => c.unit.groupId === input.lockedGroupId)
      ? input.lockedGroupId
      : null;
  let exhausted = false;
  let remaining = all.filter((c) => !drawn.has(c.unit.id));
  let scope = locked ? remaining.filter((c) => c.unit.groupId === locked) : remaining;
  if (scope.length === 0) {
    // 当前大区域（或全部）已抽完：触发彩蛋并重新开始
    exhausted = true;
    remaining = all;
    scope = locked ? all.filter((c) => c.unit.groupId === locked) : all;
    if (scope.length === 0) scope = all;
  }

  // 第一段：大区域
  const groupId =
    locked && scope.some((c) => c.unit.groupId === locked)
      ? locked
      : pickFirstStageGroup(scope, rng);

  // 第二段：大区域内 Gumbel-Max（命中想吃时按份数加权）
  const inGroup = scope.filter((c) => c.unit.groupId === groupId);
  const hits = inGroup.filter((c) => c.n > 0);
  const pool = hits.length > 0 ? hits : inGroup;
  let best = pool[0];
  let bestKey = -Infinity;
  for (const c of pool) {
    const key =
      c.g / params.tau + Math.log(Math.max(c.n, 1)) + gumbel(rng);
    if (key > bestKey) {
      bestKey = key;
      best = c;
    }
  }

  const likeCount = hits.length > 0 ? best.n : 0;
  return {
    unitId: best.unit.id,
    groupId,
    egg: null,
    exhausted,
    relaxLevel: relax,
    relaxNotes,
    likeCount,
    reason:
      likeCount > 0
        ? `${likeCount} 人想吃，且没人反对`
        : `从 ${inGroup.length} 个候选中随机选中`,
  };
}
