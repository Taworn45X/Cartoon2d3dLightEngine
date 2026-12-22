#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { validateStoryboard, sanitizeStoryboard } from "./qa/validate.mjs";
import { buildTemplateStoryboard, VALID_TEMPLATES } from "./templates.mjs";
import { compileBeatSheet } from "./director/compile-beats.mjs";
import { loadAssetCatalog, buildAssetLock } from "./assets/catalog-node.mjs";
import { writeAssSubtitles } from "./render/ass-subtitles.mjs";
import { synthesizeShots, resolveFfmpeg, resolvePython } from "./tts/synth.mjs";
import { alignVoiceover } from "./tts/align.mjs";
import { writeSrt } from "./tts/srt.mjs";
import { mixAudio } from "./audio/mixer.mjs";
import { extractWavEnvelope } from "./audio/envelope.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(__dirname, "..");

function parseFlags(args) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = args[i + 1];
      if (next && !next.startsWith("--")) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(a);
    }
  }
  return { positional, flags };
}

function parseProjectFlags(args) {
  const { positional, flags } = parseFlags(args);
  if (positional.length === 0 && typeof flags.own === "string") {
    positional.push(flags.own);
    flags.own = true;
  }
  return { positional, flags };
}
function resolveStoryboardPath(target) {
  if (!target) throw new Error("Missing <storyboard.json> path.");
  const abs = path.resolve(target);
  if (fs.existsSync(abs) && fs.statSync(abs).isDirectory()) {
    return path.join(abs, "storyboard.json");
  }
  return abs;
}

async function cmdValidate(args) {
  const { positional, flags } = parseFlags(args);
  const sbPath = resolveStoryboardPath(positional[0]);
  if (flags.fix) {
    const { storyboard, fixes } = sanitizeStoryboard(sbPath, { engineRoot: ENGINE_ROOT });
    if (fixes.length > 0) {
      fs.writeFileSync(sbPath, JSON.stringify(storyboard, null, 2) + "\n", "utf8");
      console.log(`AUTO-FIX (${fixes.length} change(s)) in ${sbPath}:`);
      for (const f of fixes) console.log(`  ~ ${f}`);
    } else {
      console.log(`AUTO-FIX: no changes needed for ${sbPath}`);
    }
  }
  const res = validateStoryboard(sbPath, { engineRoot: ENGINE_ROOT });

  for (const w of res.warnings) {
    console.warn(`WARN: ${w}`);
  }
  if (!res.ok) {
    console.error(`INVALID (${res.elapsedMs} ms): ${sbPath}`);
    for (const err of res.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }
  if (flags.strict && res.warnings.length > 0) {
    console.error(
      `STRICT FAILED (${res.warnings.length} warning(s)): resolve all warnings above before rendering ${sbPath}`
    );
    process.exit(1);
  }
  console.log(
    `OK (${res.elapsedMs} ms): ${sbPath} [${res.storyboard.style}/${res.storyboard.mood}, ${res.storyboard.shots.length} shot(s)]`
  );
}

async function cmdVoice(args) {
  const { positional, flags } = parseProjectFlags(args);
  const sbPath = resolveStoryboardPath(positional[0]);
  const res = validateStoryboard(sbPath, { engineRoot: ENGINE_ROOT });
  if (!res.ok) {
    console.error(`Validation failed for ${sbPath}:`);
    for (const err of res.errors) console.error(`  - ${err}`);
    process.exit(1);
  }
  if (flags.strict && res.warnings.length > 0) {
    for (const w of res.warnings) console.warn(`WARN: ${w}`);
    console.error(
      `STRICT FAILED (${res.warnings.length} warning(s)): resolve all warnings above before rendering ${sbPath}`
    );
    process.exit(1);
  }

  const projectDir = path.dirname(sbPath);
  const sb = res.storyboard;

  const synthRes = await synthesizeShots(sb, projectDir, {
    force: Boolean(flags.force),
    own: flags.own,
  });
  console.log(
    `TTS (${synthRes.ownCount ? `own:${synthRes.ownCount}, ` : ""}${sb.voice.provider}:${sb.voice.id}): ${synthRes.synthCount} synthesized, ${synthRes.cachedCount} cached`
  );

  const alignRes = alignVoiceover(sb, synthRes.lines, projectDir, {
    tempo: flags.tempo ? Number(flags.tempo) : undefined,
  });
  if (fs.existsSync(alignRes.voiceoverPath)) {
    const speechEnvelope = extractWavEnvelope(alignRes.voiceoverPath, Number(sb.meta?.fps || 30));
    if (speechEnvelope.length > 0) {
      alignRes.timing.speechEnvelope = speechEnvelope;
      fs.writeFileSync(alignRes.timingPath, JSON.stringify(alignRes.timing, null, 2) + "\n", "utf8");
    }
  }
  console.log(
    `Aligned: duration=${alignRes.timing.duration}s, tempo=${alignRes.tempo}, hushWindows=${alignRes.timing.hushWindows.length}`
  );

  const srtName = `${path.basename(projectDir)}.th_TH.srt`;
  const srtPath = writeSrt(sb, alignRes.timing, path.join(projectDir, srtName));
  const mixRes = mixAudio(sb, alignRes.timing, projectDir, alignRes.voiceoverPath);

  console.log(`Created:`);
  console.log(`  timing:    ${alignRes.timingPath}`);
  console.log(`  voiceover: ${alignRes.voiceoverPath}`);
  console.log(`  mix:       ${mixRes.mixPath} (${mixRes.cues.length} sfx cue(s))`);
  console.log(`  srt:       ${srtPath}`);
}

function ensureFfmpegInPath() {
  try {
    const ff = resolveFfmpeg();
    const dir = path.dirname(ff);
    if (dir && dir !== "." && !(process.env.PATH || "").includes(dir)) {
      process.env.PATH = `${dir}${path.delimiter}${process.env.PATH || ""}`;
    }
  } catch {
    // doctor/voice will report missing ffmpeg
  }
}

async function cmdInit(args) {
  const { positional, flags } = parseFlags(args);
  const slug = positional[0];
  if (!slug) {
    throw new Error(
      `Usage: node core/cli.mjs init <slug> [--style 2d-sketch|2d-atmos|3d-diorama] [--template ${VALID_TEMPLATES.join("|")}] [--force]`
    );
  }
  const style = flags.style || "2d-sketch";
  const manifestPath = path.join(ENGINE_ROOT, "styles", style, "manifest.json");
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Unknown style "${style}". Allowed: 2d-sketch, 2d-atmos, 3d-diorama`);
  }
  const m = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const projDir = path.join(ENGINE_ROOT, "projects", slug);
  const sbPath = path.join(projDir, "storyboard.json");
  if (fs.existsSync(sbPath) && !flags.force) {
    throw new Error(`Already exists: ${sbPath} (use --force to overwrite)`);
  }
  fs.mkdirSync(projDir, { recursive: true });

  const template = typeof flags.template === "string" ? flags.template : null;
  const seed = flags.seed !== undefined && Number.isInteger(Number(flags.seed)) ? Number(flags.seed) : 1;
  const starter = buildTemplateStoryboard({ slug, style, manifest: m, template, seed });
  fs.writeFileSync(sbPath, JSON.stringify(starter, null, 2) + "\n", "utf8");
  console.log(`Initialized: ${sbPath}${template ? ` (blueprint: ${template})` : ""}`);
  if (template) {
    console.log(`Tip: This is a structural beat blueprint — customize scenes, outfits, actions, and Thai dialogue for your story.`);
  }
  console.log(`Allowed moods:   ${(m.moods || []).join(", ")}`);
  console.log(`Allowed scenes:  ${(m.scenes || []).join(", ")}`);
  console.log(`Allowed cameras: ${(m.cameras || []).join(", ")}`);
  console.log(`Allowed props:   ${(m.props || []).join(", ")}`);
}

async function cmdFrames(args) {
  ensureFfmpegInPath();
  const { positional, flags } = parseFlags(args);
  const sbPath = resolveStoryboardPath(positional[0]);
  const projectDir = path.dirname(sbPath);
  const slug = path.basename(projectDir);
  const videoPath = flags.video ? path.resolve(flags.video) : path.join(projectDir, "renders", `${slug}-final.mp4`);
  const outPath = flags.out ? path.resolve(flags.out) : path.join(projectDir, "renders", "sheet.jpg");
  if (!fs.existsSync(videoPath)) {
    throw new Error(`Rendered video not found: ${videoPath}. Run 'render' or 'make' first.`);
  }
  const { generateContactSheet } = await import("./qa/sheet.mjs");
  const res = await generateContactSheet({ videoPath, outPath });
  console.log(`Contact sheet: ${res.outPath || outPath}`);
}

async function cmdLock(args) {
  const { positional, flags } = parseFlags(args);
  const sbPath = resolveStoryboardPath(positional[0]);
  const sb = JSON.parse(fs.readFileSync(sbPath, "utf8"));
  if (flags.seed !== undefined) {
    const parsedSeed = Number(flags.seed);
    if (!Number.isInteger(parsedSeed)) throw new Error(`Invalid --seed "${flags.seed}": must be an integer.`);
    sb.seed = parsedSeed;
  }
  const catalog = loadAssetCatalog(ENGINE_ROOT);
  sb.assetLock = buildAssetLock(sb, catalog);
  fs.writeFileSync(sbPath, JSON.stringify(sb, null, 2) + "\n", "utf8");
  const v = validateStoryboard(sbPath, { engineRoot: ENGINE_ROOT });
  if (!v.ok) {
    console.error(`Lock written but validation failed for ${sbPath}:`);
    for (const err of v.errors) console.error(`  - ${err}`);
    process.exit(1);
  }
  console.log(`Locked ${Object.keys(sb.assetLock.assets).length} asset(s) (catalog v${sb.assetLock.catalogVersion}) in ${sbPath}`);
}

async function cmdRender(args) {
  ensureFfmpegInPath();
  const { positional, flags } = parseProjectFlags(args);
  const sbPath = resolveStoryboardPath(positional[0]);
  const v = validateStoryboard(sbPath, { engineRoot: ENGINE_ROOT });
  if (!v.ok) {
    console.error(`Validation failed for ${sbPath}:`);
    for (const err of v.errors) console.error(`  - ${err}`);
    process.exit(1);
  }
  const projectDir = path.dirname(sbPath);
  const slug = path.basename(projectDir);
  const timingPath = path.join(projectDir, "timing.json");
  const mixPath = path.join(projectDir, "mix.wav");
  const outPath = flags.out ? path.resolve(flags.out) : path.join(projectDir, "renders", `${slug}-final.mp4`);
  const style = flags.style || v.storyboard.style;
  const isProxy = Boolean(flags.proxy);
  const isDraft = Boolean(flags.draft) && !isProxy;
  const is2k = Boolean(flags["2k"]) && !isDraft && !isProxy;
  const rawActingMode = flags["acting-mode"];
  if (rawActingMode !== undefined && rawActingMode !== "legacy" && rawActingMode !== "preview") {
    throw new Error(`Invalid --acting-mode "${rawActingMode}". Expected "legacy" or "preview".`);
  }
  const actingMode = rawActingMode === "legacy" ? "legacy" : "preview";
  const logicalW = Number(v.storyboard.meta?.width || 1080);
  const logicalH = Number(v.storyboard.meta?.height || 1920);
  const isLandscape = logicalW > logicalH;
  const draftWidth = isProxy
    ? (isLandscape ? 480 : 270)
    : isDraft
      ? (isLandscape ? 960 : 540)
      : is2k
        ? (isLandscape ? 2560 : 1440)
        : undefined;
  const draftHeight = isProxy
    ? (isLandscape ? 270 : 480)
    : isDraft
      ? (isLandscape ? 540 : 960)
      : is2k
        ? (isLandscape ? 1440 : 2560)
        : undefined;
  const effectiveFps = flags.fps
    ? Number(flags.fps)
    : (isProxy ? 8 : isDraft ? 15 : Number(v.storyboard.meta?.fps || 30));
  const voiceoverPath = path.join(projectDir, "assets", "voice", "voiceover.wav");
  const timing = fs.existsSync(timingPath) ? JSON.parse(fs.readFileSync(timingPath, "utf8")) : null;
  const speechEnvelope = fs.existsSync(voiceoverPath) ? extractWavEnvelope(voiceoverPath, effectiveFps) : [];
  if (timing && speechEnvelope.length > 0) {
    timing.speechEnvelope = speechEnvelope;
  }

  // Reuse the recorded voice while bringing older mixes up to date with the current scene and action cues.
  if (timing && fs.existsSync(voiceoverPath)) {
    mixAudio(v.storyboard, timing, projectDir, voiceoverPath);
  }

  let res;
  if ((style === "2d-sketch" || style === "2d-atmos") && flags.backend === "rust") {
    if (!fs.existsSync(timingPath)) {
      throw new Error(`Missing ${timingPath}. Run 'voice' first for 2D renders.`);
    }
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    const silentPath = path.join(path.dirname(outPath), `${slug}-2d-silent.mp4`);
    const engine2dBin = fs.existsSync("/usr/local/bin/engine-2d")
      ? "/usr/local/bin/engine-2d"
      : path.join(ENGINE_ROOT, "engine-2d", "target", "release", process.platform === "win32" ? "engine-2d.exe" : "engine-2d");
    const binCmd = fs.existsSync(engine2dBin) ? engine2dBin : "engine-2d";
    execFileSync(binCmd, ["--storyboard", sbPath, "--timing", timingPath, "--out", silentPath], { stdio: "inherit" });

    const assPath = path.join(projectDir, `${slug}.th_TH.ass`);
    writeAssSubtitles(v.storyboard, timing, assPath);

    const ffmpeg = resolveFfmpeg();
    const ffArgs = ["-y", "-loglevel", "error", "-i", silentPath];
    const hasAudio = fs.existsSync(mixPath);
    if (hasAudio) ffArgs.push("-i", mixPath);
    const escapedAss = assPath.replace(/\\/g, "/").replace(/:/g, "\\:");
    if (flags.subtitles !== "false") {
      ffArgs.push("-vf", `ass='${escapedAss}'`, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "medium", "-crf", "18");
    } else {
      ffArgs.push("-c:v", "copy");
    }
    if (hasAudio) {
      ffArgs.push("-c:a", "aac", "-b:a", "192k", "-shortest");
    } else {
      ffArgs.push("-an");
    }
    ffArgs.push("-movflags", "+faststart", outPath);
    execFileSync(ffmpeg, ffArgs, { stdio: "inherit" });
    const fps = effectiveFps;
    const dur = Number(timing.duration || 1);
    res = { ok: true, outPath, frames: Math.ceil(dur * fps), fps, duration: dur, hasAudio, assPath };
  } else {
    const hasForma = v.storyboard.shots.some((s) => Array.isArray(s.forma_parts) && s.forma_parts.length > 0);
    if (hasForma) {
      const formaMod = await import("../styles/3d-diorama/forma-build.mjs");
      if (typeof formaMod.buildFormaParts === "function") {
        await formaMod.buildFormaParts({ storyboardPath: sbPath });
      }
    }

    const { renderWithBrowserPipe } = await import("./render/browser-pipe.mjs");
    res = await renderWithBrowserPipe({
      storyboardPath: sbPath,
      timingPath: fs.existsSync(timingPath) ? timingPath : undefined,
      audioPath: fs.existsSync(mixPath) ? mixPath : undefined,
      outPath,
      width: draftWidth,
      height: draftHeight,
      fps: flags.fps ? Number(flags.fps) : undefined,
      proxy: isProxy,
      draft: isDraft,
      is2k,
      actingMode,
      maxDuration: flags["max-duration"] ? Number(flags["max-duration"]) : undefined,
      style,
      gpu: Boolean(flags.gpu || process.env.LIGHTENGINE_GPU === "1"),
      speechEnvelope: speechEnvelope.length > 0 ? speechEnvelope : undefined,
    });
  }
  console.log(`Rendered: ${res.outPath} (${res.frames} frames, ${res.duration}s)`);

  const { checkLuma } = await import("./qa/luma-check.mjs");
  const luma = await checkLuma({ videoPath: res.outPath });
  if (!luma.ok) {
    console.warn(`WARN luma-check: ${JSON.stringify(luma)}`);
  } else {
    console.log(`QA luma-check: OK`);
  }

  const { generateContactSheet } = await import("./qa/sheet.mjs");
  const sheetPath = path.join(path.dirname(res.outPath), "sheet.jpg");
  await generateContactSheet({ videoPath: res.outPath, outPath: sheetPath });
  console.log(`QA sheet:      ${sheetPath}`);
}

async function cmdMake(args) {
  await cmdVoice(args);
  await cmdRender(args);
}

async function cmdCompileBeats(args) {
  const { positional, flags } = parseFlags(args);
  const beatsTarget = positional[0];
  if (!beatsTarget) {
    throw new Error("Usage: node core/cli.mjs compile-beats <beats.json> [--out <storyboard.json>]");
  }
  const beatsPath = path.resolve(beatsTarget);
  if (!fs.existsSync(beatsPath)) {
    throw new Error(`Beat sheet not found: ${beatsPath}`);
  }
  const beatSheet = JSON.parse(fs.readFileSync(beatsPath, "utf8"));
  const storyboard = compileBeatSheet(beatSheet, { style: typeof flags.style === "string" ? flags.style : undefined });
  const outPath = flags.out ? path.resolve(flags.out) : path.join(path.dirname(beatsPath), "storyboard.json");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(storyboard, null, 2) + "\n", "utf8");
  const cuts = storyboard.shots.reduce((sum, s) => sum + 1 + (Array.isArray(s.cameraBeats) ? s.cameraBeats.length : 0), 0);
  console.log(
    `Compiled: ${outPath} [${storyboard.style}/${storyboard.mood}, ${storyboard.shots.length} shot(s), ${cuts} camera cut(s)]`
  );
}

async function cmdDoctor() {
  const checks = [];
  checks.push({ name: "node", ok: true, detail: process.version });

  try {
    const ff = resolveFfmpeg();
    const r = spawnSync(ff, ["-version"], { encoding: "utf8" });
    const firstLine = (r.stdout || "").split("\n")[0].trim();
    checks.push({ name: "ffmpeg", ok: r.status === 0, detail: `${ff} (${firstLine})` });
  } catch (err) {
    checks.push({ name: "ffmpeg", ok: false, detail: err.message });
  }

  try {
    const py = resolvePython();
    checks.push({ name: "python+edge-tts", ok: true, detail: `${py.cmd} ${py.pre.join(" ")}`.trim() });
  } catch (err) {
    checks.push({ name: "python+edge-tts", ok: false, detail: err.message });
  }

  for (const style of ["2d-sketch", "2d-atmos", "3d-diorama", "2din3dland"]) {
    const mPath = path.join(ENGINE_ROOT, "styles", style, "manifest.json");
    checks.push({ name: `manifest:${style}`, ok: fs.existsSync(mPath), detail: mPath });
  }

  let allOk = true;
  for (const c of checks) {
    if (!c.ok) allOk = false;
    console.log(`${c.ok ? "OK  " : "FAIL"} ${c.name.padEnd(20)} ${c.detail}`);
  }
  if (!allOk) process.exit(1);
}

function printHelp() {
  console.log(`LightEngine CLI

Usage:
  node core/cli.mjs init <slug> [--style 2d-sketch|2d-atmos|3d-diorama|2din3dland] [--template comedy|horror|action|explainer|street_race|cinematic_story] [--force]
  node core/cli.mjs compile-beats <beats.json> [--out <storyboard.json>]
  node core/cli.mjs validate <storyboard.json> [--fix] [--strict]
  node core/cli.mjs lock <storyboard.json> [--seed <int>]
  node core/cli.mjs voice <storyboard.json> [--force] [--tempo <n>] [--strict] [--own]
  node core/cli.mjs render <storyboard.json> [--out <final.mp4>] [--max-duration <sec>] [--proxy] [--draft] [--2k] [--acting-mode legacy|preview]
  node core/cli.mjs make <storyboard.json> [--force] [--max-duration <sec>] [--proxy] [--draft] [--2k] [--acting-mode legacy|preview] [--strict] [--own]
  node core/cli.mjs frames <storyboard.json> [--video <mp4>] [--out <sheet.jpg>]
  node core/cli.mjs doctor`);
}

const [, , cmd, ...rest] = process.argv;
try {
  if (cmd === "init") await cmdInit(rest);
  else if (cmd === "compile-beats") await cmdCompileBeats(rest);
  else if (cmd === "validate") await cmdValidate(rest);
  else if (cmd === "lock") await cmdLock(rest);
  else if (cmd === "voice") await cmdVoice(rest);
  else if (cmd === "frames") await cmdFrames(rest);
  else if (cmd === "render") await cmdRender(rest);
  else if (cmd === "make") await cmdMake(rest);
  else if (cmd === "doctor") await cmdDoctor();
  else {
    printHelp();
    if (cmd && cmd !== "--help" && cmd !== "-h") process.exit(1);
  }
} catch (err) {
  console.error(`Error: ${err.message}`);
  process.exit(1);
}
