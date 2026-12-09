import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  NoCandidatesError,
  combineScores,
  daysBetween,
  draw,
  drawGroup,
  historyAverage,
  recencyFactor,
} from "./engine";
import {
  DEFAULT_PARAMS,
  type DrawInput,
  type EngineUnit,
  type Participant,
} from "./types";

// 固定时间：北京时间 2026-12-08（周二）12:00
const TUE = new Date("2026-12-08T04:00:00Z");
const THU = new Date("2026-12-10T04:00:00Z");

function unit(
  id: string,
  groupId: string,
  tags: string[],
  extra: Partial<EngineUnit> = {}
): EngineUnit {
  return {
    id,
    groupId,
    name: id,
    windows: [{ id, floorId: null, tags }],
    ...extra,
  };
}

function person(id: string, extra: Partial<Participant> = {}): Participant {
  return {
    userId: id,
    likes: [],
    dislikes: [],
    noExplore: false,
    meals: {},
    ...extra,
  };
}

function seeded(seed = 1) {
  let s = seed >>> 0;
  return () => {
    // mulberry32
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function base(over: Partial<DrawInput>): DrawInput {
  return {
    units: [],
    participants: [person("a")],
    groupIds: ["g1"],
    drawnIds: [],
    lockedGroupId: null,
    now: TUE,
    rng: seeded(42),
    ...over,
  };
}

function sample(input: DrawInput, n: number, seed = 7) {
  const rng = seeded(seed);
  const counts: Record<string, number> = {};
  for (let i = 0; i < n; i++) {
    const out = draw({ ...input, rng });
    counts[out.unitId] = (counts[out.unitId] ?? 0) + 1;
  }
  return counts;
}

describe("基础函数", () => {
  it("近期系数按日历日", () => {
    assert.equal(recencyFactor(0), 0.7);
    assert.equal(recencyFactor(1), 0.8);
    assert.equal(recencyFactor(2), 0.8);
    assert.equal(recencyFactor(3), 0.9);
    assert.equal(recencyFactor(6), 0.9);
    assert.equal(recencyFactor(7), 1);
    assert.equal(daysBetween("2026-12-01", "2026-12-08"), 7);
  });

  it("历史评分：一年内最近 5 条、时间加权，没有则 null", () => {
    assert.equal(historyAverage([], "w", "2026-12-08"), null);
    const records = [
      { windowId: null, date: "2026-12-07", rating: 10 }, // 1 天，权重 1
      { windowId: null, date: "2026-10-09", rating: 4 }, // 60 天，权重 0.8
      { windowId: null, date: "2025-01-01", rating: 1 }, // 超过一年，忽略
      { windowId: null, date: "2026-12-06", rating: null }, // 未评分，忽略
    ];
    const avg = historyAverage(records, "w", "2026-12-08")!;
    assert.ok(Math.abs(avg - (10 * 1 + 4 * 0.8) / 1.8) < 1e-6);
    // 超过 5 条只取最近 5 条
    const many = Array.from({ length: 8 }, (_, i) => ({
      windowId: null,
      date: `2026-12-0${8 - i > 0 ? Math.max(1, 8 - i) : 1}`,
      rating: i < 5 ? 10 : 1,
    }));
    assert.ok(historyAverage(many, "w", "2026-12-08")! > 5);
  });

  it("多人合成：单人=自己，相同=原值，低分拉低综合分", () => {
    assert.equal(combineScores([7], DEFAULT_PARAMS), 7);
    assert.ok(Math.abs(combineScores([6, 6, 6], DEFAULT_PARAMS) - 6) < 1e-6);
    const g = combineScores([9, 5, 5], DEFAULT_PARAMS);
    assert.ok(g < 6.33); // 低于平均
    assert.ok(g > 5);
    // 高于中位数的狂热者权重低 → 比低分者更不容易拉动结果
    assert.ok(
      combineScores([5, 5, 9], DEFAULT_PARAMS) <
        combineScores([9, 9, 5], DEFAULT_PARAMS)
    );
  });
});

describe("筛选规则", () => {
  const units = [
    unit("hotpot", "g1", ["火锅", "辣"]), // 只有辣
    unit("mala", "g1", ["麻辣烫", "辣", "不辣"]), // 辣度可选
    unit("sushi", "g1", ["日料", "不辣"]),
  ];

  it("不吃辣：保留带「不辣」标签的，排除仅辣", () => {
    const counts = sample(
      base({ units, participants: [person("a", { dislikes: ["辣"] })] }),
      600
    );
    assert.equal(counts["hotpot"], undefined);
    assert.ok(counts["mala"] > 0);
    assert.ok(counts["sushi"] > 0);
  });

  it("想吃命中就只在命中里抽，且不吃优先否决", () => {
    const counts = sample(
      base({
        units,
        participants: [
          person("a", { likes: ["辣"] }),
          person("b", { dislikes: ["辣"] }),
        ],
      }),
      600
    );
    // b 不吃辣 → hotpot 被否决；a 想吃辣 → 命中的只剩 mala
    assert.deepEqual(Object.keys(counts), ["mala"]);
  });

  it("自己既不吃又想吃：命中想吃则豁免自己的不吃", () => {
    const out = draw(
      base({
        units,
        participants: [person("a", { dislikes: ["辣"], likes: ["火锅"] })],
      })
    );
    assert.equal(out.unitId, "hotpot");
  });

  it("没有命中想吃时走常规抽取", () => {
    const counts = sample(
      base({ units, participants: [person("a", { likes: ["韩餐"] })] }),
      900
    );
    assert.deepEqual(Object.keys(counts).sort(), ["hotpot", "mala", "sushi"]);
  });

  it("可按餐厅 id、楼层 id 匹配", () => {
    const canteen: EngineUnit = {
      id: "canteen",
      groupId: "g1",
      name: "canteen",
      windows: [
        { id: "c-1f-a", floorId: "c-1f", tags: ["米饭", "不辣"] },
        { id: "c-2f-b", floorId: "c-2f", tags: ["面条", "不辣"] },
      ],
    };
    const dislikeFloor = draw(
      base({
        units: [canteen, unit("x", "g1", ["日料", "不辣"])],
        participants: [person("a", { dislikes: ["c-1f", "c-2f"] })],
      })
    );
    assert.equal(dislikeFloor.unitId, "x");
    const likeId = draw(
      base({
        units: [canteen, unit("x", "g1", ["日料", "不辣"])],
        participants: [person("a", { likes: ["canteen"] })],
      })
    );
    assert.equal(likeId.unitId, "canteen");
  });

  it("禁止探索：没吃过的店被过滤", () => {
    const meals = { mala: [{ windowId: null, date: "2026-11-01", rating: 8 }] };
    const out = sample(
      base({
        units,
        participants: [person("a", { noExplore: true, meals })],
      }),
      200
    );
    assert.deepEqual(Object.keys(out), ["mala"]);
  });
});

describe("放宽", () => {
  it("全部命中不吃时放宽，被忽略的店降权但仍能抽到", () => {
    const units = [unit("a", "g1", ["火锅", "辣"]), unit("b", "g1", ["烧烤", "辣"])];
    const out = draw(
      base({
        units,
        participants: [person("p", { dislikes: ["辣"] })],
      })
    );
    assert.equal(out.relaxLevel, 2);
    assert.ok(out.relaxNotes.join("").includes("不吃"));
  });

  it("禁止探索且没有熟店时放宽到级别 1", () => {
    const out = draw(
      base({
        units: [unit("a", "g1", ["日料", "不辣"])],
        participants: [person("p", { noExplore: true })],
      })
    );
    assert.equal(out.relaxLevel, 1);
  });

  it("放宽级别全局统一：别的区域有候选就不放宽", () => {
    const units = [
      unit("a", "g1", ["火锅", "辣"]),
      unit("b", "g2", ["日料", "不辣"]),
    ];
    const out = draw(
      base({
        units,
        groupIds: ["g1", "g2"],
        participants: [person("p", { dislikes: ["辣"] })],
      })
    );
    assert.equal(out.relaxLevel, 0);
    assert.equal(out.unitId, "b");
  });

  it("没有任何单元时抛出 NoCandidatesError", () => {
    assert.throws(() => draw(base({ units: [] })), NoCandidatesError);
  });
});

describe("随机分布", () => {
  it("无偏好时组内均匀", () => {
    const units = Array.from({ length: 4 }, (_, i) => unit(`u${i}`, "g1", ["米饭", "不辣"]));
    const counts = sample(base({ units }), 8000);
    for (const u of units) {
      assert.ok(counts[u.id] / 8000 > 0.22);
      assert.ok(counts[u.id] / 8000 < 0.28);
    }
  });

  it("Gumbel-Max 与 softmax(G/τ) 一致", () => {
    // 评分 9 与 5，τ=3 → 概率比 e^(4/3)
    const units = [unit("hi", "g1", ["米饭", "不辣"]), unit("lo", "g1", ["米饭", "不辣"])];
    const meals = {
      hi: [{ windowId: null, date: "2026-11-30", rating: 9 }],
      lo: [{ windowId: null, date: "2026-11-30", rating: 5 }],
    };
    const n = 30000;
    const counts = sample(base({ units, participants: [person("a", { meals })] }), n);
    const expected = Math.exp(9 / 3) / (Math.exp(9 / 3) + Math.exp(5 / 3));
    assert.ok(counts["hi"] / n > expected - 0.02);
    assert.ok(counts["hi"] / n < expected + 0.02);
  });

  it("多人想吃按份数（multiset）加权", () => {
    const units = [unit("x", "g1", ["火锅", "辣"]), unit("y", "g1", ["日料", "不辣"])];
    const n = 20000;
    const counts = sample(
      base({
        units,
        participants: [
          person("a", { likes: ["火锅"] }),
          person("b", { likes: ["火锅"] }),
          person("c", { likes: ["火锅"] }),
          person("d", { likes: ["日料"] }),
        ],
      }),
      n
    );
    assert.ok(counts["x"] / n > 0.72);
    assert.ok(counts["x"] / n < 0.78);
  });

  it("第一段：只在有想吃命中的大区域里按最大份数加权", () => {
    const units = [
      unit("a1", "g1", ["火锅", "辣"]),
      unit("b1", "g2", ["日料", "不辣"]),
      unit("c1", "g3", ["米饭", "不辣"]),
    ];
    const n = 12000;
    const counts = sample(
      base({
        units,
        groupIds: ["g1", "g2", "g3"],
        participants: [
          person("a", { likes: ["火锅"] }),
          person("b", { likes: ["火锅"] }),
          person("c", { likes: ["日料"] }),
        ],
      }),
      n
    );
    assert.equal(counts["c1"], undefined);
    assert.ok(counts["a1"] / n > 0.63); // 2/3
    assert.ok(counts["a1"] / n < 0.7);
  });

  it("单人想吃命中的店概率明显更高且 100% 在命中里", () => {
    const units = [
      ...Array.from({ length: 8 }, (_, i) => unit(`n${i}`, "g1", ["米饭", "不辣"])),
      unit("hit", "g1", ["日料", "不辣"]),
    ];
    const counts = sample(
      base({ units, participants: [person("a", { likes: ["日料"] })] }),
      300
    );
    assert.equal(counts["hit"], 300);
  });
});

describe("重抽、锁定与彩蛋", () => {
  const units = [
    unit("a", "g1", ["米饭", "不辣"]),
    unit("b", "g1", ["米饭", "不辣"]),
    unit("c", "g1", ["米饭", "不辣"]),
    unit("z", "g2", ["米饭", "不辣"]),
  ];

  it("重抽保持大区域，且不重复，抽完触发 exhausted", () => {
    const rng = seeded(3);
    const first = draw(base({ units, groupIds: ["g1", "g2"], rng }));
    const group = first.groupId!;
    const inGroup = units.filter((u) => u.groupId === group).map((u) => u.id);
    const drawnIds = [first.unitId];
    const picked = [first.unitId];
    for (let i = 1; i < inGroup.length; i++) {
      const out = draw(
        base({ units, groupIds: ["g1", "g2"], drawnIds, lockedGroupId: group, rng })
      );
      assert.equal(out.groupId, group);
      assert.equal(out.exhausted, false);
      assert.ok(!picked.includes(out.unitId));
      picked.push(out.unitId);
      drawnIds.push(out.unitId);
    }
    assert.deepEqual([...picked].sort(), [...inGroup].sort());
    const out = draw(
      base({ units, groupIds: ["g1", "g2"], drawnIds, lockedGroupId: group, rng })
    );
    assert.equal(out.exhausted, true);
    assert.equal(out.groupId, group);
  });

  it("重抽时命中想吃的先抽完，再轮到其他候选", () => {
    const us = [
      unit("hit1", "g1", ["火锅", "辣"]),
      unit("hit2", "g1", ["火锅", "辣"]),
      unit("other", "g1", ["米饭", "不辣"]),
    ];
    const p = [person("a", { likes: ["火锅"] })];
    const rng = seeded(11);
    const drawnIds: string[] = [];
    const order: string[] = [];
    for (let i = 0; i < 3; i++) {
      const out = draw(base({ units: us, participants: p, drawnIds, lockedGroupId: "g1", rng }));
      order.push(out.unitId);
      drawnIds.push(out.unitId);
    }
    assert.equal(order[2], "other");
    assert.deepEqual(order.slice(0, 2).sort(), ["hit1", "hit2"]);
  });

  it("周四彩蛋约 1/3，其他日子没有，一轮最多一次", () => {
    const withKfc = [...units, unit("kfc", "g3", ["炸鸡汉堡", "不辣", "KFC"])];
    const rng = seeded(5);
    let thu = 0;
    let tue = 0;
    const n = 6000;
    for (let i = 0; i < n; i++) {
      if (draw(base({ units: withKfc, now: THU, kfcUnitId: "kfc", rng })).egg === "kfc") thu++;
      if (draw(base({ units: withKfc, now: TUE, kfcUnitId: "kfc", rng })).egg === "kfc") tue++;
    }
    assert.ok(thu / n > 0.3);
    assert.ok(thu / n < 0.37);
    assert.equal(tue, 0);
    const again = draw(
      base({ units: withKfc, now: THU, kfcUnitId: "kfc", drawnIds: ["kfc"], rng: () => 0 })
    );
    assert.equal(again.egg, null);
  });

  it("KFC 彩蛋不锁定大区域（groupId 为 null）", () => {
    const out = draw(
      base({
        units: [...units, unit("kfc", "g3", ["炸鸡汉堡", "不辣"])],
        now: THU,
        kfcUnitId: "kfc",
        rng: () => 0,
      })
    );
    assert.equal(out.egg, "kfc");
    assert.equal(out.groupId, null);
  });

  it("食堂：任一合格窗口即可，多人可来自不同窗口", () => {
    const canteen: EngineUnit = {
      id: "canteen",
      groupId: "g1",
      name: "canteen",
      windows: [
        { id: "w1", floorId: "f1", tags: ["米饭", "辣", "不辣"] },
        { id: "w2", floorId: "f2", tags: ["面条", "不辣"] },
      ],
    };
    const out = draw(
      base({
        units: [canteen],
        participants: [
          person("a", { dislikes: ["米饭"] }),
          person("b", { dislikes: ["面条"] }),
        ],
      })
    );
    assert.equal(out.unitId, "canteen");
    assert.equal(out.relaxLevel, 0);
  });

  it("默认随机源（crypto.randomInt）正常工作", () => {
    const out = draw({
      units,
      participants: [person("a")],
      groupIds: ["g1"],
      drawnIds: [],
      lockedGroupId: null,
      now: TUE,
    });
    assert.ok(["a", "b", "c"].includes(out.unitId));
  });

  it("两段式先抽大区 drawGroup：遵守想吃大区加权与周四彩蛋", () => {
    const u2 = [
      unit("a1", "g1", ["火锅", "辣"]),
      unit("b1", "g2", ["日料", "不辣"]),
    ];
    const gOut = drawGroup(
      base({
        units: u2,
        groupIds: ["g1", "g2"],
        participants: [person("a", { likes: ["日料"] })],
      })
    );
    assert.equal(gOut.egg, null);
    assert.equal(gOut.groupId, "g2");
    assert.equal(gOut.candidateCount, 1);

    const eggOut = drawGroup(
      base({
        units: [...u2, unit("kfc", "g3", ["炸鸡汉堡", "不辣"])],
        groupIds: ["g1", "g2"],
        now: THU,
        kfcUnitId: "kfc",
        rng: () => 0,
      })
    );
    assert.equal(eggOut.egg?.unitId, "kfc");
  });
});
