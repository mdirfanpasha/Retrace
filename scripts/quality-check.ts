/**
 * RETRACE Quality Gate Runner (`npm run quality:check`)
 *
 * Executes configured static, unit, integration, security, accessibility,
 * production build, and dependency audit checks. Reports NOT CONFIGURED for
 * any missing external harness and never fabricates PASS indicators.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

interface CheckResult {
  name: string;
  status: "PASS" | "FAIL" | "NOT CONFIGURED";
  durationMs: number;
  detail: string;
}

function runStep(name: string, cmd: string, args: string[]): CheckResult {
  const start = Date.now();
  const useShell = process.platform === "win32" && !path.isAbsolute(cmd);
  const res = spawnSync(cmd, args, {
    stdio: "pipe",
    encoding: "utf8",
    shell: useShell,
  });
  const durationMs = Date.now() - start;
  if (res.status === 0) {
    return { name, status: "PASS", durationMs, detail: "Completed with exit code 0" };
  }
  const output = (res.stderr || res.stdout || "").trim().split("\n").slice(-5).join(" | ");
  return {
    name,
    status: "FAIL",
    durationMs,
    detail: output || `Exited with status ${res.status ?? 1}`,
  };
}

function main() {
  const results: CheckResult[] = [];

  results.push(runStep("TypeScript (tsc --noEmit)", "npm", ["run", "typecheck"]));
  results.push(runStep("ESLint (eslint .)", "npm", ["run", "lint"]));
  results.push(runStep("Prettier Format Check", "npm", ["run", "format:check"]));
  results.push(runStep("Circular Import Check (check:arch)", "npm", ["run", "check:arch"]));
  results.push(
    runStep("Unit & Matching Benchmark Tests", "npx", [
      "vitest",
      "run",
      "tests/matching-benchmark.test.ts",
      "tests/leaflet-map.test.tsx",
      "tests/smart-location-picker.test.tsx",
      "tests/api-helpers-architecture.test.ts",
    ])
  );
  results.push(
    runStep("Integration & Security Workflow Tests", "npx", [
      "vitest",
      "run",
      "tests/backend-security-workflow.test.ts",
      "tests/lost-found-core-workflow.test.ts",
      "tests/supabase-auth-db.test.tsx",
      "tests/demo-sandbox-security.test.tsx",
      "tests/security-regression.test.ts",
      "tests/agents-comprehensive.test.ts",
    ])
  );
  results.push(
    runStep("Accessibility Tests (axe-core)", "npx", [
      "vitest",
      "run",
      "tests/frontend-accessibility.test.tsx",
    ])
  );
  results.push(runStep("Production Build (next build)", "npm", ["run", "build"]));

  // Python worker pytest check if venv exists
  const winPy = path.resolve(process.cwd(), "services/video-worker/.venv/Scripts/python.exe");
  const unixPy = path.resolve(process.cwd(), "services/video-worker/.venv/bin/python");
  const pyBin = fs.existsSync(winPy) ? winPy : fs.existsSync(unixPy) ? unixPy : null;
  if (pyBin) {
    results.push(
      runStep("Python Video Worker (pytest)", pyBin, [
        "-m",
        "pytest",
        "-q",
        "services/video-worker/tests/test_worker.py",
      ])
    );
  } else {
    results.push({
      name: "Python Video Worker (pytest)",
      status: "NOT CONFIGURED",
      durationMs: 0,
      detail: "services/video-worker/.venv not found",
    });
  }

  // Dependency audit (npm audit --audit-level=high)
  results.push(
    runStep("Dependency Security Audit (npm audit)", "npm", ["audit", "--audit-level=high"])
  );

  // Supabase pgTAP local CLI check
  const hasSupabaseCli =
    spawnSync("supabase", ["--version"], { stdio: "ignore", shell: process.platform === "win32" })
      .status === 0;
  if (!hasSupabaseCli) {
    results.push({
      name: "Supabase pgTAP RLS Suite",
      status: "NOT CONFIGURED",
      durationMs: 0,
      detail: "supabase CLI not installed globally; run `npx supabase test db` with Docker",
    });
  } else {
    results.push(runStep("Supabase pgTAP RLS Suite", "supabase", ["test", "db"]));
  }

  console.log("\n================ RETRACE QUALITY GATE ================\n");
  for (const r of results) {
    const secs = (r.durationMs / 1000).toFixed(2);
    console.log(`[${r.status}] ${r.name} (${secs}s) — ${r.detail}`);
  }
  console.log("\n======================================================\n");

  const failed = results.filter((r) => r.status === "FAIL");
  if (failed.length > 0) {
    process.exitCode = 1;
  }
}

main();
