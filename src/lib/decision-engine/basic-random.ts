import crypto from "node:crypto";
import type { DecisionContext, DecisionResult, DecisionStrategy } from "./types";

/**
 * 占位随机策略（Uniform Random）
 *
 * 供项目骨架阶段使用：在经过「排除范围」过滤后的剩余候选池中均匀随机抽取一家。
 * 后续与组员讨论完正式推荐算法（权重、防吃腻冷却、Issue #1 星期四优先推荐 KFC 等）后，
 * 可直接新增策略文件并在 index.ts 中切换默认策略，无需改动 UI 或接口层。
 */
export const basicRandomStrategy: DecisionStrategy = {
  id: "basic-random",
  name: "基础随机（占位策略）",
  description: "在排除后的剩余候选池中均匀随机抽取一家（待替换为正式算法）",
  decide(ctx: DecisionContext): DecisionResult {
    const idx = crypto.randomInt(0, ctx.candidates.length);
    const picked = ctx.candidates[idx];
    return {
      picked,
      strategyId: this.id,
      reason: `从排除后的 ${ctx.candidates.length} 家候选餐厅中随机选中（当前使用占位随机引擎）`,
    };
  },
};
