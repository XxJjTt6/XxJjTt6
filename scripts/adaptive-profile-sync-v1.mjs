#!/usr/bin/env node
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { decideAdaptiveSync, hasUsageChange, readOwnerCommitDates } from "./lib/adaptive-profile-sync-v1.mjs";

const graph = JSON.parse(fs.readFileSync("data/tokscale-graph.json", "utf8"));
const previous = JSON.parse(execFileSync("git", ["show", "HEAD:data/tokscale-graph.json"], {
  encoding: "utf8", maxBuffer: 32 * 1024 * 1024
}));
const decision = decideAdaptiveSync({
  graph, commitDates: readOwnerCommitDates(process.cwd()), usageChanged: hasUsageChange(graph, previous)
});
if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `commit=${decision.shouldCommit}\n`);
console.log(JSON.stringify(decision));
