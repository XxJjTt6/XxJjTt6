export function tokscaleHourlyPlan() {
  return [
    { name: "codexClaudeGemini", args: ["submit", "--client", "codex,claude,gemini"] },
    { name: "antigravityScan", args: ["antigravity", "sync"] },
    // Tokscale reconciles the three Antigravity sources only from one full-history family scan.
    { name: "antigravity", args: ["submit", "--client", "antigravity,antigravity-cli,antigravity-extension"] }
  ];
}

export function submissionError(result) {
  if (result?.error?.code === "ETIMEDOUT") return "TIMED_OUT";
  const output = `${result?.stdout ?? ""}\n${result?.stderr ?? ""}`;
  return /not logged|unauthorized|log in|401/i.test(output) ? "AUTH_REQUIRED" : "SUBMIT_FAILED";
}
