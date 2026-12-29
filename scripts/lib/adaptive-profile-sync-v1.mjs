import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { addDays } from "./date.mjs";

const TIME_ZONE = "Asia/Shanghai";
const HALF_HOURS_PER_DAY = 48;
const BASE_BUDGET = 6;
const clock = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23"
});

export function shanghaiParts(now) {
  const parts = Object.fromEntries(clock.formatToParts(now).map(({ type, value }) => [type, value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`,
    slot: Number(parts.hour) * 2 + Math.floor(Number(parts.minute) / 30) };
}

export function yesterday(date) {
  return addDays(date, -1);
}

export function dailyTarget(graph, date) {
  const days = graph?.contributions ?? [];
  const prior = yesterday(date);
  const tokens = days.find((day) => day.date === prior)?.totals?.tokens;
  if (!Number.isFinite(tokens) || tokens <= 0) return BASE_BUDGET;

  // Rank against the preceding fortnight so a change in usage scale cannot pin the budget.
  const first = addDays(prior, -14);
  const history = days.filter((day) => day.date >= first && day.date < prior)
    .map((day) => day.totals?.tokens).filter((value) => Number.isFinite(value) && value >= 0);
  const below = history.filter((value) => value < tokens).length;
  const tied = history.filter((value) => value === tokens).length;
  const rank = history.length ? (below + tied / 2) / history.length : 0.5;
  // All runners and retries draw the same variation for the same Shanghai day.
  const variation = createHash("sha256").update(date).digest().readUInt32BE() / 2 ** 32;
  return Math.round(BASE_BUDGET + 24 * variation + 10 * rank);
}

function usageRows(graph) {
  return graph.contributions.map(({ date, totals, tokenBreakdown, clients = [] }) => ({
    date, totals, tokenBreakdown,
    clients: [...clients].sort((a, b) => a.client.localeCompare(b.client) || (a.modelId ?? "").localeCompare(b.modelId ?? ""))
  })).sort((a, b) => a.date.localeCompare(b.date));
}

export function hasUsageChange(graph, previous) {
  // Ignore profile metadata, rank, timestamps, and reordering between fetches.
  return !isDeepStrictEqual(graph.summary, previous.summary)
    || !isDeepStrictEqual(usageRows(graph), usageRows(previous));
}

export function decideAdaptiveSync({ now = new Date(), graph, commitDates = [], usageChanged = true }) {
  const { date, slot } = shanghaiParts(now);
  const target = dailyTarget(graph, date);
  const today = commitDates.map((value) => shanghaiParts(new Date(value))).filter((entry) => entry.date === date);
  const existing = today.length;
  const dueByNow = Math.floor((slot + 1) * target / HALF_HOURS_PER_DAY);
  const shouldCommit = usageChanged && existing < dueByNow && !today.some((entry) => entry.slot === slot);
  return { date, slot, target, existing, dueByNow, usageChanged, shouldCommit };
}

export function readOwnerCommitDates(repo) {
  const result = spawnSync("git", ["log", "-n", "500", "--format=%aI%x09%ae", "origin/main"],
    { cwd: repo, encoding: "utf8", timeout: 30_000 });
  if (result.status !== 0 || result.error) throw new Error("Could not count current profile commits");
  return result.stdout.trim().split("\n").map((line) => line.split("\t"))
    .filter(([, email]) => email && !/github-actions\[bot\]/i.test(email))
    .map(([date]) => date);
}
