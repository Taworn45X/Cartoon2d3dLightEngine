/**
 * Forma-3D Asset Builder for 3d-diorama style.
 * Compiles `forma_parts[]` from storyboard.json (or a direct Forma-Pipe snippet)
 * using `npx -y forma-3d eval --strict --out <id>.glb --render <id>_4view.png`.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { spawn } from "node:child_process";

function runFormaEval({ code, dialect = "pipe", strict = true, glbPath, renderPath }) {
  return new Promise((resolve, reject) => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "forma-"));
    const tmpFile = path.join(tmpDir, "part.forma");
    fs.writeFileSync(tmpFile, code, "utf8");

    const args = ["-y", "forma-3d", "eval", "--dialect", dialect];
    if (strict) args.push("--strict");
    if (glbPath) args.push("--out", glbPath);
    if (renderPath) args.push("--render", renderPath);
    args.push(tmpFile);

    const isWin = process.platform === "win32";
    const child = isWin
      ? spawn("cmd.exe", ["/c", "npx", ...args], { stdio: ["ignore", "pipe", "pipe"] })
      : spawn("npx", args, { stdio: ["ignore", "pipe", "pipe"] });

    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d.toString()));
    child.stderr.on("data", (d) => (stderr += d.toString()));

    child.on("error", (err) => {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      reject(err);
    });

    child.on("close", (codeExit) => {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      if (codeExit !== 0) {
        return reject(new Error(`forma-3d eval failed (${codeExit}):\n${stderr || stdout}`));
      }
      resolve({ stdout: stdout.trim(), stderr: stderr.trim() });
    });
  });
}

/**
 * Build all unique `forma_parts[]` in a storyboard.json into `outDir`.
 * @param {object} options
 * @param {string} [options.storyboardPath]
 * @param {string} [options.outDir]
 * @param {boolean} [options.strict=true]
 */
export async function buildFormaParts(options) {
  const storyboardPath = path.resolve(options.storyboardPath);
  const storyboard = JSON.parse(fs.readFileSync(storyboardPath, "utf8"));
  const outDir = path.resolve(
    options.outDir || path.join(path.dirname(storyboardPath), "assets", "forma")
  );
  fs.mkdirSync(outDir, { recursive: true });

  const uniqueParts = new Map();
  for (const shot of storyboard.shots || []) {
    for (const part of shot.forma_parts || []) {
      if (!part?.id || uniqueParts.has(part.id)) continue;
      const code = part.pipe || part.code;
      if (!code) continue;
      uniqueParts.set(part.id, {
        id: part.id,
        code,
        dialect: part.dialect || (part.pipe ? "pipe" : "compact"),
      });
    }
  }

  const results = [];
  for (const part of uniqueParts.values()) {
    const glbPath = path.join(outDir, `${part.id}.glb`);
    const renderPath = path.join(outDir, `${part.id}_4view.png`);
    const evalOut = await runFormaEval({
      code: part.code,
      dialect: part.dialect,
      strict: options.strict !== false,
      glbPath,
      renderPath,
    });
    results.push({
      id: part.id,
      glbPath,
      renderPath,
      ok: fs.existsSync(glbPath) && fs.existsSync(renderPath),
      log: evalOut.stdout,
    });
  }

  return { ok: results.every((r) => r.ok), outDir, parts: results };
}

/**
 * Build a single Forma snippet directly (useful for smoke tests & CLI).
 */
export async function buildSingleFormaSnippet({ id = "sample", pipe, dialect = "pipe", strict = true, outDir }) {
  const targetDir = path.resolve(outDir);
  fs.mkdirSync(targetDir, { recursive: true });
  const glbPath = path.join(targetDir, `${id}.glb`);
  const renderPath = path.join(targetDir, `${id}_4view.png`);
  const evalOut = await runFormaEval({ code: pipe, dialect, strict, glbPath, renderPath });
  return {
    id,
    glbPath,
    renderPath,
    ok: fs.existsSync(glbPath) && fs.existsSync(renderPath),
    log: evalOut.stdout,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const getArg = (flag) => {
    const i = args.indexOf(flag);
    return i >= 0 ? args[i + 1] : undefined;
  };

  const storyboardPath = getArg("--storyboard");
  const pipeCode = getArg("--pipe");
  const outDir = getArg("--out") || "./forma_out";

  if (pipeCode) {
    buildSingleFormaSnippet({
      id: getArg("--id") || "sample",
      pipe: pipeCode,
      dialect: getArg("--dialect") || "pipe",
      strict: !args.includes("--no-strict"),
      outDir,
    })
      .then((res) => console.log(JSON.stringify(res, null, 2)))
      .catch((err) => {
        console.error(err);
        process.exit(1);
      });
  } else if (storyboardPath) {
    buildFormaParts({
      storyboardPath,
      outDir: getArg("--out"),
      strict: !args.includes("--no-strict"),
    })
      .then((res) => console.log(JSON.stringify(res, null, 2)))
      .catch((err) => {
        console.error(err);
        process.exit(1);
      });
  } else {
    console.error("Usage: node forma-build.mjs --storyboard <path> [--out <dir>] | --pipe <code_str> --id <name> --out <dir>");
    process.exit(1);
  }
}
