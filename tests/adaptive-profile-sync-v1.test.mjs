import test from "node:test";
import assert from "node:assert/strict";
import { dailyTarget, decideAdaptiveSync, hasUsageChange } from "../scripts/lib/adaptive-profile-sync-v1.mjs";

const day = (date, tokens) => ({ date, totals: { tokens } });
const graph = (tokens) => ({ contributions: [
  day("2026-10-19", 100), day("2026-10-20", 500_000_000),
  day("2026-11-02", 2_000_000_000), day("2026-11-03", tokens)
] });

test("the prior day is ranked against only the preceding 14 days, including ties", () => {
  const target = (tokens) => dailyTarget(graph(tokens), "2026-11-04");
  const low = target(100_000_000);
  assert.equal(target(1_000_000_000), low + 5);
  assert.equal(target(4_000_000_000), low + 10);
  assert.ok([low + 2, low + 3].includes(target(500_000_000)));
  const updated = graph(1_000_000_000);
  updated.contributions.push(day("2026-11-04", 5_000_000_000));
  assert.equal(dailyTarget(updated, "2026-11-04"), low + 5);
  assert.equal(target(0), 6);
  assert.equal(dailyTarget({ contributions: [] }, "2026-11-04"), 6);
});

test("daily ceilings vary even at high volume and remain stable across retries", () => {
  const days = Array.from({ length: 62 }, (_, index) => day(
    new Date(Date.UTC(2026, 10, index + 1)).toISOString().slice(0, 10), 3_000_000_000
  ));
  const targets = days.slice(1).map(({ date }) => {
    const target = dailyTarget({ contributions: days }, date);
    assert.equal(target, dailyTarget({ contributions: [...days].reverse() }, date));
    assert.ok(target >= 6 && target <= 40);
    return target;
  });
  assert.ok(Math.max(...targets) - Math.min(...targets) >= 20);
});

test("48 checks respect the ceiling when each check has new data", () => {
  for (const tokens of [0, 15_000_000, 60_000_000, 1_000_000_000_000]) {
    const commits = [];
    for (let slot = 0; slot < 48; slot += 1) {
      const now = new Date(Date.UTC(2026, 10, 3, 16) + slot * 30 * 60_000 + 13 * 60_000);
      const decision = decideAdaptiveSync({ now, graph: graph(tokens), commitDates: commits });
      if (decision.shouldCommit) commits.push(now.toISOString());
    }
    assert.equal(commits.length, dailyTarget(graph(tokens), "2026-11-04"));
  }
});

test("skip timestamp, rank and ordering changes but publish corrected model usage", () => {
  const previous = graph(500);
  previous.contributions.at(-1).clients = [
    { client: "codex", models: { a: { tokens: 500 } } }, { client: "claude" }
  ];
  const current = structuredClone(previous);
  current.meta = { generatedAt: "2026-11-04T00:00:00Z" };
  current.profile = { rank: 500, submissionCount: 3000 };
  current.contributions.reverse();
  current.contributions[0].clients.reverse();
  assert.equal(hasUsageChange(current, previous), false);
  current.contributions[0].clients[1].models = { b: { tokens: 500 } };
  assert.equal(hasUsageChange(current, previous), true);
  assert.equal(hasUsageChange(graph(501), previous), true);
});

test("unused budget does not cause stale commits or two publishes in one slot", () => {
  const options = { now: new Date("2026-11-04T15:43:00Z"), graph: graph(1000) };
  assert.equal(decideAdaptiveSync({ ...options, usageChanged: false }).shouldCommit, false);
  assert.equal(decideAdaptiveSync(options).shouldCommit, true);
  assert.equal(decideAdaptiveSync({ ...options, commitDates: ["2026-11-04T15:31:00Z"] }).shouldCommit, false);
});

test("other owner commits consume the budget and the Shanghai day resets at 00:00", () => {
  const previous = Array.from({ length: 40 }, () => "2026-11-03T15:59:00.000Z");
  const now = new Date("2026-11-04T15:43:00.000Z");
  const commits = Array.from({ length: 40 }, () => "2026-11-04T00:00:00.000Z");
  assert.equal(decideAdaptiveSync({ now, graph: graph(15_000_000), commitDates: [...previous, ...commits] }).shouldCommit, false);
  assert.equal(decideAdaptiveSync({ now: new Date("2026-11-03T16:43:00.000Z"), graph: graph(15_000_000), commitDates: previous }).existing, 0);
});
