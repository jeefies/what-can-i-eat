"use client";

import { useMemo, useState } from "react";
import { GitBranch, GitCommitHorizontal, RotateCcw, Clock } from "lucide-react";
import type { RestaurantRevision } from "@/lib/types";

interface GitVersionTreeProps {
  restaurantId: string;
  revisions: RestaurantRevision[];
  onReverted: () => Promise<void>;
}

interface PositionedNode {
  rev: RestaurantRevision;
  row: number;
  lane: number;
}

const LANE_COLORS = [
  "#4078F2", // One Light Blue / Tender Primary
  "#50A14F", // One Light Green / Tender Lime
  "#C18401", // Amber / Tender Gold
  "#0184BC", // Cyan / Tender Ice Blue
  "#E45649", // Crimson / Tender Red
];

function formatTime(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function GitVersionTree({
  restaurantId,
  revisions,
  onReverted,
}: GitVersionTreeProps) {
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    const head = revisions.find((r) => r.isHead);
    return head?.id ?? revisions[revisions.length - 1]?.id ?? null;
  });
  const [reverting, setReverting] = useState(false);
  const [revertMessage, setRevertMessage] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Build DAG lane layout: newest at top (row 0), oldest at bottom
  const layout = useMemo(() => {
    // Revisions arrive ordered chronologically ASC from API
    const revMap = new Map<string, RestaurantRevision>();
    const childrenMap = new Map<string, string[]>();
    for (const r of revisions) {
      revMap.set(r.id, r);
      if (r.parentId) {
        const list = childrenMap.get(r.parentId) ?? [];
        list.push(r.id);
        childrenMap.set(r.parentId, list);
      }
    }

    // Assign lanes forward in time: first child continues parent's lane,
    // subsequent children (created when reverting/branching from an older commit) open a new lane
    const laneOf = new Map<string, number>();
    let maxLane = 0;

    for (const r of revisions) {
      if (!r.parentId || !laneOf.has(r.parentId)) {
        laneOf.set(r.id, 0);
      } else {
        const siblings = childrenMap.get(r.parentId) ?? [];
        const parentLane = laneOf.get(r.parentId) ?? 0;
        const idx = siblings.indexOf(r.id);
        if (idx <= 0) {
          laneOf.set(r.id, parentLane);
        } else {
          maxLane += 1;
          laneOf.set(r.id, maxLane);
        }
      }
    }

    // Display newest first (top = row 0)
    const desc = [...revisions].reverse();
    const nodes: PositionedNode[] = desc.map((rev, row) => ({
      rev,
      row,
      lane: laneOf.get(rev.id) ?? 0,
    }));

    const nodeById = new Map<string, PositionedNode>();
    for (const n of nodes) nodeById.set(n.rev.id, n);

    return {
      nodes,
      nodeById,
      revMap,
      laneCount: Math.max(1, maxLane + 1),
    };
  }, [revisions]);

  const selectedNode =
    (selectedId ? layout.nodeById.get(selectedId) : null) ??
    layout.nodes[0] ??
    null;
  const selectedRev = selectedNode?.rev ?? null;
  const parentRev =
    selectedRev?.parentId ? layout.revMap.get(selectedRev.parentId) ?? null : null;

  async function handleRevert(targetRevisionId: string) {
    setReverting(true);
    setError(null);
    try {
      const res = await fetch(`/api/restaurants/${restaurantId}/revert`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetRevisionId,
          message: revertMessage.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "回滚失败");
        return;
      }
      setRevertMessage("");
      await onReverted();
      const newHead = (data.revisions as RestaurantRevision[] | undefined)?.find(
        (r) => r.isHead
      );
      if (newHead) setSelectedId(newHead.id);
    } catch {
      setError("网络请求失败");
    } finally {
      setReverting(false);
    }
  }

  if (revisions.length === 0) {
    return (
      <div
        className="text-center py-8 text-sm"
        style={{ color: "var(--md-on-surface-variant)" }}
      >
        暂无版本历史
      </div>
    );
  }

  const ROW_H = 64;
  const LANE_W = 24;
  const LEFT_PAD = 18;
  const svgWidth = LEFT_PAD * 2 + (layout.laneCount - 1) * LANE_W + 12;
  const svgHeight = layout.nodes.length * ROW_H;

  return (
    <div className="space-y-4">
      <div
        className="flex items-center justify-between text-xs px-1"
        style={{ color: "var(--md-on-surface-variant)" }}
      >
        <span className="flex items-center gap-1.5 font-medium">
          <GitBranch className="w-4 h-4" />
          共 {revisions.length} 个版本节点 · 点击任意节点查看 Diff 或一键回滚
        </span>
      </div>

      {/* Commit Graph List */}
      <div className="m3-card p-3 overflow-x-auto">
        <div className="relative flex" style={{ minHeight: svgHeight }}>
          {/* Left SVG DAG Lines & Dots */}
          <svg
            width={svgWidth}
            height={svgHeight}
            className="shrink-0 select-none"
          >
            {/* Parent edges */}
            {layout.nodes.map((node) => {
              const x1 = LEFT_PAD + node.lane * LANE_W;
              const y1 = node.row * ROW_H + ROW_H / 2;
              const edges: React.ReactNode[] = [];

              if (node.rev.parentId) {
                const parent = layout.nodeById.get(node.rev.parentId);
                if (parent) {
                  const x2 = LEFT_PAD + parent.lane * LANE_W;
                  const y2 = parent.row * ROW_H + ROW_H / 2;
                  const color =
                    LANE_COLORS[node.lane % LANE_COLORS.length];
                  const midY = (y1 + y2) / 2;
                  const d =
                    x1 === x2
                      ? `M ${x1} ${y1} L ${x2} ${y2}`
                      : `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;
                  edges.push(
                    <path
                      key={`p-${node.rev.id}`}
                      d={d}
                      fill="none"
                      stroke={color}
                      strokeWidth={2.5}
                      strokeLinecap="round"
                    />
                  );
                }
              }

              // Dashed edge showing revert origin (previous HEAD)
              if (node.rev.revertedFromId) {
                const origin = layout.nodeById.get(node.rev.revertedFromId);
                if (origin) {
                  const x2 = LEFT_PAD + origin.lane * LANE_W;
                  const y2 = origin.row * ROW_H + ROW_H / 2;
                  edges.push(
                    <path
                      key={`r-${node.rev.id}`}
                      d={`M ${x1} ${y1} Q ${(x1 + x2) / 2 + 12} ${(y1 + y2) / 2}, ${x2} ${y2}`}
                      fill="none"
                      stroke="var(--md-outline)"
                      strokeWidth={1.5}
                      strokeDasharray="4 4"
                      opacity={0.75}
                    />
                  );
                }
              }

              return edges;
            })}

            {/* Commit Circles */}
            {layout.nodes.map((node) => {
              const cx = LEFT_PAD + node.lane * LANE_W;
              const cy = node.row * ROW_H + ROW_H / 2;
              const color = LANE_COLORS[node.lane % LANE_COLORS.length];
              const isSelected = selectedRev?.id === node.rev.id;

              return (
                <g
                  key={`dot-${node.rev.id}`}
                  className="cursor-pointer"
                  onClick={() => setSelectedId(node.rev.id)}
                >
                  {isSelected && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={10}
                      fill={color}
                      opacity={0.22}
                    />
                  )}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={node.rev.isHead ? 6.5 : 5}
                    fill={node.rev.isHead ? color : "var(--md-surface-container-lowest)"}
                    stroke={color}
                    strokeWidth={2.5}
                  />
                </g>
              );
            })}
          </svg>

          {/* Right Commit Rows */}
          <div className="flex-1 min-w-0">
            {layout.nodes.map((node) => {
              const isSelected = selectedRev?.id === node.rev.id;
              return (
                <button
                  key={node.rev.id}
                  type="button"
                  onClick={() => setSelectedId(node.rev.id)}
                  className="w-full text-left px-3 rounded-2xl flex flex-col justify-center transition-colors cursor-pointer"
                  style={{
                    height: ROW_H,
                    backgroundColor: isSelected
                      ? "var(--md-surface-container-high)"
                      : "transparent",
                  }}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-[11px] px-1.5 py-0.5 rounded-md bg-black/5 dark:bg-white/10 shrink-0">
                      {node.rev.id.slice(0, 7)}
                    </span>
                    {node.rev.isHead && (
                      <span
                        className="text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0"
                        style={{
                          backgroundColor: "var(--md-primary)",
                          color: "var(--md-on-primary)",
                        }}
                      >
                        HEAD
                      </span>
                    )}
                    {node.rev.revertedFromId && (
                      <span
                        className="text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0"
                        style={{
                          backgroundColor: "var(--md-tertiary-container)",
                          color: "var(--md-on-tertiary-container)",
                        }}
                      >
                        回滚分叉
                      </span>
                    )}
                    <span className="text-sm font-medium truncate">
                      {node.rev.message}
                    </span>
                  </div>
                  <div
                    className="flex items-center gap-2 text-xs mt-1"
                    style={{ color: "var(--md-on-surface-variant)" }}
                  >
                    <span>@{node.rev.authorUsername}</span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatTime(node.rev.createdAt)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Selected Revision Snapshot + Diff + Revert */}
      {selectedRev && (
        <div className="m3-card-tonal p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <GitCommitHorizontal
                className="w-4 h-4"
                style={{ color: "var(--md-primary)" }}
              />
              <span className="text-sm font-semibold">
                版本快照 {selectedRev.id.slice(0, 7)}
              </span>
              {selectedRev.isHead && (
                <span
                  className="text-xs px-2 py-0.5 rounded-full font-medium"
                  style={{
                    backgroundColor: "var(--md-primary-container)",
                    color: "var(--md-on-primary-container)",
                  }}
                >
                  当前生效版本
                </span>
              )}
            </div>
            <span
              className="text-xs"
              style={{ color: "var(--md-on-surface-variant)" }}
            >
              作者 @{selectedRev.authorUsername}
            </span>
          </div>

          {/* Field-by-field diff compared to parent revision */}
          <div className="space-y-2 text-xs">
            <DiffRow
              label="名称"
              prev={parentRev?.name}
              curr={selectedRev.name}
            />
            <DiffRow
              label="大区域"
              prev={parentRev?.zoneName}
              curr={selectedRev.zoneName}
            />
            <DiffRow
              label="标签"
              prev={parentRev ? parentRev.tags.join(", ") || "（无）" : undefined}
              curr={selectedRev.tags.join(", ") || "（无）"}
            />
            <DiffRow
              label="备注"
              prev={parentRev ? parentRev.note || "（空）" : undefined}
              curr={selectedRev.note || "（空）"}
            />
          </div>

          {!selectedRev.isHead && (
            <div className="pt-2 border-t space-y-2.5" style={{ borderColor: "var(--md-outline-variant)" }}>
              <input
                type="text"
                value={revertMessage}
                onChange={(e) => setRevertMessage(e.target.value)}
                placeholder={`可选填写回滚说明（默认：revert: 恢复到版本 ${selectedRev.id.slice(0, 7)}）`}
                className="m3-input w-full px-3.5 py-2.5 text-xs"
              />
              {error && (
                <p className="text-xs" style={{ color: "var(--md-error)" }}>
                  {error}
                </p>
              )}
              <button
                type="button"
                disabled={reverting}
                onClick={() => handleRevert(selectedRev.id)}
                className="m3-btn-tonal px-4 py-2.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {reverting ? "正在恢复版本..." : "从此版本分叉并恢复为当前 HEAD"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function DiffRow({
  label,
  prev,
  curr,
}: {
  label: string;
  prev?: string;
  curr: string;
}) {
  const changed = prev !== undefined && prev !== curr;
  return (
    <div
      className="rounded-xl px-3 py-2"
      style={{ backgroundColor: "var(--md-surface-container-lowest)" }}
    >
      <div
        className="font-semibold mb-0.5"
        style={{ color: "var(--md-on-surface-variant)" }}
      >
        {label}
        {changed && (
          <span
            className="ml-2 text-[10px] px-1.5 py-0.5 rounded-md"
            style={{
              backgroundColor: "var(--md-primary-container)",
              color: "var(--md-on-primary-container)",
            }}
          >
            已变更
          </span>
        )}
      </div>
      {changed && (
        <div
          className="line-through opacity-75 mb-0.5"
          style={{ color: "var(--md-error)" }}
        >
          - {prev}
        </div>
      )}
      <div className="font-medium break-words">
        {changed ? `+ ${curr}` : curr}
      </div>
    </div>
  );
}
