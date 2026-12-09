/**
 * 抽取引擎的输入输出类型（纯数据，不依赖数据库）。
 * 算法规则见 docs/algorithm-design.md。
 */

export interface EngineWindow {
  /** 窗口 id；非食堂的单店用店铺自身 id */
  id: string;
  floorId: string | null;
  tags: string[];
}

export interface EngineUnit {
  /** 候选单元 id：食堂整座或单个餐厅 */
  id: string;
  groupId: string;
  name: string;
  windows: EngineWindow[];
}

export interface MealRecord {
  /** 用餐窗口；null = 只记了整座食堂/店铺 */
  windowId: string | null;
  /** 北京时间日期 YYYY-MM-DD */
  date: string;
  /** 1–10，未评分为 null */
  rating: number | null;
}

export interface Participant {
  userId: string;
  /** 想吃：标签 / 餐厅 id / 食堂 id / 楼层 id / 窗口 id */
  likes: string[];
  /** 不吃：同上；特殊标签「辣」= 要求带「不辣」标签 */
  dislikes: string[];
  noExplore: boolean;
  /** 候选单元 id → 用餐记录 */
  meals: Record<string, MealRecord[]>;
}

export interface DrawInput {
  units: EngineUnit[];
  participants: Participant[];
  /** 本轮选中的大区域 */
  groupIds: string[];
  /** 本轮已抽到的单元（重抽时排除） */
  drawnIds: string[];
  /** 重抽时锁定的大区域（不重抽大区域） */
  lockedGroupId: string | null;
  now: Date;
  /** 周四彩蛋用的 KFC 单元 id */
  kfcUnitId?: string;
  /** 可注入的随机源，返回 [0,1) */
  rng?: () => number;
}

export type RelaxLevel = 0 | 1 | 2;

export interface DrawOutput {
  unitId: string;
  /** 抽中的大区域；周四 KFC 彩蛋为 null（不锁区域） */
  groupId: string | null;
  egg: "kfc" | null;
  /** 当前大区域已全部抽完（触发血红彩蛋），本次结果已重新开始 */
  exhausted: boolean;
  relaxLevel: RelaxLevel;
  /** 面向用户的放宽说明 */
  relaxNotes: string[];
  /** 命中想吃的人数（份数）；0 表示未走想吃池 */
  likeCount: number;
  reason: string;
}

export interface EngineParams {
  tau: number;
  beta: number;
  defaultRating: number;
  dislikeRelaxFactor: number;
  exploreRelaxFactor: number;
  kfcProbability: number;
}

export const DEFAULT_PARAMS: EngineParams = {
  tau: 3,
  beta: 0.3,
  defaultRating: 5,
  dislikeRelaxFactor: 0.1,
  exploreRelaxFactor: 0.8,
  kfcProbability: 1 / 3,
};
