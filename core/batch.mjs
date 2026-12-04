/**
 * Deterministic batch production runner + real timing/memory telemetry.
 * Usage:
 *   node core/batch.mjs --projects projects/smoke-3d,projects/showcase-reusable [--cmd render|make] [--max-duration 3] [--out batch-report.json]
 */

import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(__dirname, "..");

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const k = a.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) out[k] = true;
      else {
        out[k] = next;
        i++;
      }
    }
  }
  return out;
}

function runCli(cliArgs) {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const child = spawn(process.execPath, [path.join(ENGINE_ROOT, "core/cli.mjs"), ...cliArgs], {
      cwd: ENGINE_ROOT,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d.toString()));
    child.stderr.on("data", (d) => (stderr += d.toString()));
    child.on("close", (code) => {
      resolve({
        ok: code === 0,
        exitCode: code,
        elapsedSec: +((performance.now() - t0) / 1000).toFixed(2),
        stdout: stdout.trim(),
        stderr: stderr.trim(),
      });
    });
  });
}

async function main() {
  const flags = parseArgs(process.argv.slice(2));
  const list = String(flags.projects || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!list.length) {
    console.error("Usage: node core/batch.mjs --projects p1,p2 [--cmd render|make] [--max-duration <sec>] [--out report.json]");
    process.exit(1);
  }

  const cmd = flags.cmd || "render";
  const maxDur = flags["max-duration"] ? String(flags["max-duration"]) : null;
  const startedAt = new Date().toISOString();
  const tAll = performance.now();
  const results = [];

  for (const proj of list) {
    const args = [cmd, proj];
    if (maxDur) args.push("--max-duration", maxDur);
    const res = await runCli(args);
    results.push({
      project: proj,
      cmd,
      ok: res.ok,
      exitCode: res.exitCode,
      elapsedSec: res.elapsedSec,
      summary: res.stdout.split("\n").slice(-3).join(" | "),
      ...(res.ok ? {} : { error: res.stderr.slice(-500) }),
    });
    console.log(`[batch] ${proj}: ${res.ok ? "OK" : "FAIL"} (${res.elapsedSec}s)`);
  }

  const report = {
    startedAt,
    totalElapsedSec: +((performance.now() - tAll) / 1000).toFixed(2),
    passed: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok).length,
    hostRssMb: +(process.memoryUsage().rss / (1024 * 1024)).toFixed(1),
    results,
  };

  if (flags.out) {
    fs.writeFileSync(path.resolve(flags.out), JSON.stringify(report, null, 2) + "\n", "utf8");
  }
  console.log(JSON.stringify(report, null, 2));
  if (report.failed > 0) process.exit(1);
}

main();
