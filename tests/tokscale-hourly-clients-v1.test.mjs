import test from "node:test";
import assert from "node:assert/strict";
import { tokscaleHourlyPlan, submissionError } from "../scripts/lib/tokscale-hourly-clients-v1.mjs";

test("hourly plan includes Gemini CLI and the complete Antigravity family", () => {
  assert.deepEqual(tokscaleHourlyPlan(), [
    { name: "codexClaudeGemini", args: ["submit", "--client", "codex,claude,gemini"] },
    { name: "antigravityScan", args: ["antigravity", "sync"] },
    { name: "antigravity", args: ["submit", "--client", "antigravity,antigravity-cli,antigravity-extension"] }
  ]);
  assert.ok(tokscaleHourlyPlan().every((step) => !step.args.some((arg) => /since|today|week|month/.test(arg))));
});

test("submission errors retain only safe diagnostic codes", () => {
  assert.equal(submissionError({ error: { code: "ETIMEDOUT" } }), "TIMED_OUT");
  assert.equal(submissionError({ stderr: "401 unauthorized" }), "AUTH_REQUIRED");
  assert.equal(submissionError({ stderr: "private path and record text" }), "SUBMIT_FAILED");
});
