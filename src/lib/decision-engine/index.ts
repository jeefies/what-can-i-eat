import { basicRandomStrategy } from "./basic-random";
import type { DecisionContext, DecisionResult, DecisionStrategy } from "./types";

/**
 * 可插拔决策引擎注册表
 *
 * 扩展方式：
 * 1. 在 src/lib/decision-engine/ 下新增策略文件，实现 DecisionStrategy 接口
 * 2. 注册到 STRATEGIES 中，并将 DEFAULT_STRATEGY_ID 指向新策略
 */
const STRATEGIES: Record<string, DecisionStrategy> = {
  [basicRandomStrategy.id]: basicRandomStrategy,
};

export const DEFAULT_STRATEGY_ID = basicRandomStrategy.id;

export function runDecision(
  ctx: DecisionContext,
  strategyId: string = DEFAULT_STRATEGY_ID
): DecisionResult {
  if (ctx.candidates.length === 0) {
    throw new Error("NO_CANDIDATES");
  }
  const strategy = STRATEGIES[strategyId] ?? basicRandomStrategy;
  return strategy.decide(ctx);
}

export function listStrategies() {
  return Object.values(STRATEGIES).map(({ id, name, description }) => ({
    id,
    name,
    description,
  }));
}
