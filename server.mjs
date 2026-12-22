#!/usr/bin/env node
/**
 * chalkmotion-mcp — Zero-dependency MIT MCP Server (stdio JSON-RPC 2.0) & Scene Validator CLI
 *
 * Connects Antigravity, Claude Code, Codex, Cursor, Windsurf, VS Code, and Claude Desktop
 * directly to ChalkMotion's BYO-Brain studio & cloud rendering API (https://chalkmotion.app).
 *
 * Auth (optional for public tools, required for cloud BYO-Brain / render tools):
 *   - CHALKMOTION_API_KEY   : Self-serve API key (cm_live_...) from https://chalkmotion.app/#pricing
 *   - CHALKMOTION_API_BASE  : Optional override (defaults to https://chalkmotion.app)
 *
 * CLI usage:
 *   - chalkmotion-mcp                        Start stdio MCP server (default)
 *   - chalkmotion-mcp validate <path>        Offline-lint scene_0X.raw.html files (zero credits)
 *   - chalkmotion-mcp --version | --help     Show version or usage help
 */

import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

function resolveApiBase(raw) {
  const cleaned = String(raw || "https://chalkmotion.app").trim().replace(/\/+$/, "");
  let u;
  try {
    u = new URL(cleaned);
  } catch {
    throw new Error(`Invalid CHALKMOTION_API_BASE URL: ${cleaned}`);
  }
  const isLocal = u.hostname === "127.0.0.1" || u.hostname === "localhost" || u.hostname === "::1";
  if (u.protocol !== "https:" && !(u.protocol === "http:" && isLocal)) {
    throw new Error("CHALKMOTION_API_BASE must use https:// (or http://localhost / http://127.0.0.1 for local testing).");
  }
  return cleaned;
}

const API_BASE = resolveApiBase(process.env.CHALKMOTION_API_BASE);
const SERVER_INFO = { name: "chalkmotion-mcp", version: "1.2.0" };
const PROTOCOL_VERSION = "2025-03-26";

const RECOMMENDED_VOICES = [
  "auto", "clive", "lauren", "katie", "archie", "gareth",
  "quentin", "daniel", "joy", "ayala", "pierre",
  "samitha_ml", "sobhana_ml",
  "siya_hi", "sana_hi", "raed_ar", "layan_ar", "alia_ar",
  "karthik_ta", "janani_ta", "poulomi_bn", "arindam_bn", "charan_te", "shanti_te",
  "aryan_ur", "zara_ur", "galang_id", "yeji_ko", "sergei_ru", "leyla_tr",
  "ximena_es", "dario_es", "etienne_fr", "clemens_de", "yuto_ja", "yuhsin_zh",
];
const VOICE_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const API_KEY_RE = /^cm_live_[a-f0-9]{40,64}$/i;
const UPLOAD_NAME_RE = /^byob_[A-Za-z0-9._-]+\.(png|jpg|jpeg|webp|mp3|wav|m4a|ogg|webm)$/i;
const JOB_ID_RE = /^[A-Za-z0-9_-]{4,80}$/;
const ALLOWED_UPLOAD_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp", ".mp3", ".wav", ".m4a", ".ogg", ".webm"]);
const SENSITIVE_PATH_RE = /(?:^|[\\/])\.(?:ssh|aws|gnupg|kube|npmrc|netrc|env(?:\.[^\\/]*)?)(?:[\\/]|$)/i;

const FLAGSHIP_STYLES = [
  "let-ai-decide",
  "02_kurzgesagt_cosmos",
  "07_apple_keynote_studio",
  "11_cut_paper_diorama",
  "05_prussian_blueprint",
  "09_nasa_earth_ops",
];

function pickDefaultVoiceForLang(rawLang) {
  const s = String(rawLang || "").toLowerCase();
  if (/malayal|\bml\b|മലയാളം/.test(s)) return "samitha_ml";
  if (/hind|\bhi\b|हिन्द|हिंदी|hinglish|marath|\bmr\b|nepal|\bne\b/.test(s)) return "siya_hi";
  if (/arab|\bar\b|العرب/.test(s)) return "raed_ar";
  if (/urdu|\bur\b|اردو/.test(s)) return "aryan_ur";
  if (/tamil|\bta\b|தமிழ/.test(s)) return "karthik_ta";
  if (/bengal|bangla|\bbn\b|বাং/.test(s)) return "poulomi_bn";
  if (/telug|\bte\b|తెలు/.test(s)) return "charan_te";
  if (/span|\bes\b/.test(s)) return "ximena_es";
  if (/fren|\bfr\b/.test(s)) return "etienne_fr";
  if (/germ|\bde\b/.test(s)) return "clemens_de";
  if (/japan|\bja\b|日本/.test(s)) return "yuto_ja";
  if (/chin|mandar|\bzh\b|中文/.test(s)) return "yuhsin_zh";
  if (/kore|\bko\b|한국/.test(s)) return "yeji_ko";
  if (/russ|\bru\b/.test(s)) return "sergei_ru";
  if (/turk|\btr\b/.test(s)) return "leyla_tr";
  if (/indon|\bid\b/.test(s)) return "galang_id";
  if (/^en\b|english/i.test(s)) return "clive";
  return "auto";
}

function assertValidJobId(raw) {
  const id = String(raw || "").trim();
  if (!JOB_ID_RE.test(id)) {
    throw new Error("Invalid job_id (expected 4–80 alphanumeric, '_' or '-' characters).");
  }
  return id;
}

function assertAllowedLocalPath(rawPath, { label = "file", maxBytes = 25 * 1024 * 1024, allowedExts = null } = {}) {
  const resolved = path.resolve(String(rawPath || ""));
  if (!fs.existsSync(resolved)) {
    throw new Error(`Local ${label} not found: ${resolved}`);
  }
  const real = fs.realpathSync(resolved);
  if (SENSITIVE_PATH_RE.test(real)) {
    throw new Error(`Access denied for sensitive path (${label}): ${real}`);
  }
  const allowRootsRaw = String(process.env.CHALKMOTION_ALLOW_ROOTS || "").trim();
  if (allowRootsRaw) {
    const roots = allowRootsRaw.split(path.delimiter).map((r) => r.trim()).filter(Boolean).map((r) => {
      try { return fs.realpathSync(path.resolve(r)); } catch { return path.resolve(r); }
    });
    const inside = roots.some((root) => real === root || real.startsWith(root + path.sep));
    if (!inside) {
      throw new Error(`Path outside CHALKMOTION_ALLOW_ROOTS (${label}): ${real}`);
    }
  }
  const stat = fs.statSync(real);
  if (!stat.isFile()) {
    throw new Error(`Local ${label} must be a regular file: ${real}`);
  }
  if (stat.size <= 0 || stat.size > maxBytes) {
    throw new Error(`Local ${label} size (${stat.size} bytes) must be between 1 byte and ${maxBytes} bytes.`);
  }
  if (allowedExts) {
    const ext = path.extname(real).toLowerCase();
    if (!allowedExts.has(ext)) {
      throw new Error(`Unsupported file extension '${ext || "(none)"}' for ${label}. Allowed: ${Array.from(allowedExts).join(", ")}`);
    }
  }
  return real;
}

function hasValidMediaMagic(buf, ext) {
  if (!Buffer.isBuffer(buf) || buf.length < 4) return false;
  if (ext === ".png") return buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  if (ext === ".jpg" || ext === ".jpeg") return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (ext === ".webp") return buf.length >= 12 && buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP";
  if (ext === ".wav") return buf.length >= 12 && buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WAVE";
  if (ext === ".ogg") return buf.subarray(0, 4).toString("ascii") === "OggS";
  if (ext === ".webm") return buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
  if (ext === ".m4a") return buf.length >= 8 && buf.subarray(4, 8).toString("ascii") === "ftyp";
  if (ext === ".mp3") return buf.subarray(0, 3).toString("ascii") === "ID3" || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0);
  return false;
}

function resolveAuthHeader() {
  const apiKey = String(process.env.CHALKMOTION_API_KEY || "").trim();
  if (apiKey) {
    return { kind: "api_key", headers: { Authorization: `Bearer ${apiKey}` } };
  }

  const direct = String(process.env.CHALKMOTION_SESSION || "").trim();
  if (direct) {
    if (API_KEY_RE.test(direct)) {
      return { kind: "api_key", headers: { Authorization: `Bearer ${direct}` } };
    }
    return { kind: "session", headers: { "x-chalkmotion-session": direct } };
  }

  throw new Error(
    "Missing ChalkMotion credentials. Create a cm_live_... API key at https://chalkmotion.app/#pricing and set CHALKMOTION_API_KEY in your MCP server env.",
  );
}

async function apiJson(reqPath, { method = "GET", body = null, rawBody = null, contentType = null, auth = false, timeoutMs = 25000 } = {}) {
  const headers = {
    Accept: "application/json",
    "User-Agent": `${SERVER_INFO.name}/${SERVER_INFO.version}`,
  };
  if (contentType) headers["Content-Type"] = contentType;
  else if (body !== null) headers["Content-Type"] = "application/json";
  if (auth) {
    const authObj = resolveAuthHeader();
    Object.assign(headers, authObj.headers);
  }
  const res = await fetch(`${API_BASE}${reqPath}`, {
    method,
    headers,
    body: rawBody !== null ? rawBody : (body !== null ? JSON.stringify(body) : undefined),
    redirect: "error",
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text.slice(0, 500) };
  }
  if (!res.ok) {
    let hint = "";
    if (res.status === 401) {
      hint = " Verify CHALKMOTION_API_KEY or generate a new cm_live_... key at https://chalkmotion.app/#pricing.";
    } else if (res.status === 402) {
      hint = " Add render credits or upgrade your plan at https://chalkmotion.app/#pricing.";
    }
    const err = new Error(`ChalkMotion API ${method} ${reqPath} failed (${res.status}): ${json.error || text.slice(0, 220)}${hint}`);
    err.status = res.status;
    err.payload = json;
    throw err;
  }
  return json;
}

function guessContentType(filename) {
  const ext = path.extname(String(filename || "")).toLowerCase();
  const map = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".m4a": "audio/mp4",
    ".ogg": "audio/ogg",
    ".webm": "audio/webm",
    ".mp4": "video/mp4",
    ".json": "application/json",
    ".html": "text/html; charset=utf-8",
  };
  return map[ext] || "application/octet-stream";
}

function collectLocalScenes(args = {}) {
  if (args.scenes && typeof args.scenes === "object" && Object.keys(args.scenes).length > 0) {
    return args.scenes;
  }
  const htmlExts = new Set([".html", ".htm"]);
  const MAX_SCENE_BYTES = 250 * 1024;
  const scenes = {};
  if (args.scene_files && typeof args.scene_files === "object") {
    for (const [k, fp] of Object.entries(args.scene_files)) {
      const safePath = assertAllowedLocalPath(fp, { label: `scene ${k}`, maxBytes: MAX_SCENE_BYTES, allowedExts: htmlExts });
      scenes[String(k)] = fs.readFileSync(safePath, "utf8");
    }
    if (Object.keys(scenes).length > 0) return scenes;
  }
  if (args.work_dir) {
    const wd = path.resolve(String(args.work_dir));
    if (!fs.existsSync(wd)) {
      throw new Error(`work_dir does not exist: ${wd}`);
    }
    const stat = fs.statSync(wd);
    if (stat.isFile()) {
      const safePath = assertAllowedLocalPath(wd, { label: "scene HTML", maxBytes: MAX_SCENE_BYTES, allowedExts: htmlExts });
      scenes["1"] = fs.readFileSync(safePath, "utf8");
      return scenes;
    }
    if (stat.isDirectory()) {
      for (const entry of fs.readdirSync(wd).sort()) {
        const m = /^scene_(\d+)\.raw\.html$/i.exec(entry);
        if (!m) continue;
        const idx = String(Number.parseInt(m[1], 10));
        const safePath = assertAllowedLocalPath(path.join(wd, entry), { label: entry, maxBytes: MAX_SCENE_BYTES, allowedExts: htmlExts });
        scenes[idx] = fs.readFileSync(safePath, "utf8");
      }
    }
  }
  return scenes;
}

export function validateSceneHtml(html, { name = "scene_01", aspectRatio = "16:9" } = {}) {
  const src = String(html || "");
  const errors = [];
  const warnings = [];

  if (!src.trim()) {
    errors.push("HTML content is empty.");
    return { name, ok: false, errors, warnings, stats: { bytes: 0, tweens: 0, local_assets: [] } };
  }

  if (!/^\s*<!doctype\s+html>/i.test(src)) {
    errors.push("Missing <!doctype html> declaration at the start of the file.");
  }

  if (!/<script[^>]+src\s*=\s*["']\.\/gsap\.min\.js["']/i.test(src)) {
    errors.push("Missing local GSAP script tag: <script src=\"./gsap.min.js\"></script>.");
  }

  if (!/window\.__CM_SEEK\s*=/.test(src)) {
    errors.push("Missing deterministic frame-stepping hook: window.__CM_SEEK = (t) => { ... }.");
  }

  if (/<script[^>]+src\s*=\s*["']https?:\/\//i.test(src) || /<link[^>]+href\s*=\s*["']https?:\/\//i.test(src)) {
    errors.push("External http(s) <script> or <link> CDN detected. Scenes must be self-contained using local ./gsap.min.js.");
  }

  if (/gsap\.timeline\s*\(/.test(src) && !/paused\s*:\s*true/.test(src)) {
    warnings.push("gsap.timeline() should be initialized with { paused: true } for deterministic __CM_SEEK stepping.");
  }

  if (/window\.__CM_SEEK\s*=/.test(src) && !/window\.__CM_SEEK\s*\(\s*0\s*\)/.test(src)) {
    warnings.push("Call window.__CM_SEEK(0) after defining the timeline so frame 0 renders deterministically.");
  }

  if (!/id\s*=\s*["']camera_rig["']|#camera_rig\b/.test(src)) {
    warnings.push("Missing #camera_rig wrapper recommended for smooth camera motion without clipping.");
  }

  if (/backdrop-filter\s*:/i.test(src)) {
    warnings.push("Avoid backdrop-filter (can cause frame flicker or slow capture in headless Chromium).");
  }

  const externalAssetRe = /(?:src|href|url)\s*(?:=|\()\s*["']?https?:\/\/[^"')>\s]+/gi;
  const externalAssets = src.match(externalAssetRe) || [];
  if (externalAssets.length > 0 && errors.every((e) => !e.includes("External http(s)"))) {
    warnings.push("External http(s) media/asset URL detected; prefer local ./art_01_fullbleed.png, ./sprite_01.png, or ./asset_<alias>.");
  }

  if (/\b0[1-9]\s*\/\s*0[1-9]\b|1280\s*[×x]\s*720|1080\s*[×x]\s*1920/i.test(src)) {
    warnings.push("Detected slide-deck debug counter or resolution badge text (e.g. '01/04' or '1280×720'). Remove UI chrome.");
  }

  const expectedDims = aspectRatio === "9:16" ? ["1080", "1920"] : ["1280", "720"];
  if (!src.includes(expectedDims[0]) || !src.includes(expectedDims[1])) {
    warnings.push(`Expected fixed ${expectedDims[0]}x${expectedDims[1]} canvas dimensions for ${aspectRatio} aspect ratio.`);
  }

  const tweenMatches = src.match(/\.\s*(?:to|from|fromTo|set)\s*\(/g) || [];
  const localAssetMatches = Array.from(
    new Set((src.match(/\.\/(?:art_[^"'\s)]+|sprite_[^"'\s)]+|asset_[^"'\s)]+)/g) || [])),
  );

  if (localAssetMatches.length === 0) {
    warnings.push("No local illustrated assets (./art_*, ./sprite_*, ./asset_*) referenced; verify this scene isn't a bare coded gradient.");
  }

  return {
    name,
    ok: errors.length === 0,
    errors,
    warnings,
    stats: {
      bytes: Buffer.byteLength(src, "utf8"),
      tweens: tweenMatches.length,
      local_assets: localAssetMatches,
    },
  };
}

export function validateScenePack(args = {}) {
  const aspectRatio = args.aspect_ratio === "9:16" ? "9:16" : "16:9";
  const scenes = collectLocalScenes(args);
  const keys = Object.keys(scenes).sort((a, b) => Number(a) - Number(b) || a.localeCompare(b));
  if (!keys.length) {
    throw new Error("No scenes found. Provide scenes ({ '1': '<!doctype html>...' }), scene_files, or work_dir containing scene_0X.raw.html files.");
  }

  const results = keys.map((k) => {
    const label = /^\d+$/.test(k) ? `scene_${String(Number(k)).padStart(2, "0")}` : k;
    return validateSceneHtml(scenes[k], { name: label, aspectRatio });
  });

  const errorCount = results.reduce((sum, r) => sum + r.errors.length, 0);
  const warningCount = results.reduce((sum, r) => sum + r.warnings.length, 0);

  return {
    ok: errorCount === 0,
    aspect_ratio: aspectRatio,
    scene_count: results.length,
    error_count: errorCount,
    warning_count: warningCount,
    scenes: results,
  };
}

export function draftCourseAdPrompt({
  topic,
  audience = "EdTech founders and coaching institutes",
  region = "Global",
  language = "English",
  angle = "lms_upgrade",
  aspect_ratio = "16:9",
  cta = "Send 1 PDF slide for a free 30s sample at chalkmotion.app",
}) {
  const styleMap = {
    lms_upgrade: "07_apple_keynote_studio",
    before_after: "02_kurzgesagt_cosmos",
    anti_kit: "07_apple_keynote_studio",
    technical_blueprint: "05_prussian_blueprint",
    kids_story: "11_cut_paper_diorama",
    global_scale: "09_nasa_earth_ops",
  };
  const style_id = styleMap[angle] || "let-ai-decide";
  const hooks = {
    lms_upgrade: `Your ${topic} curriculum is strong. Static slides are why 80% of learners quit by slide three.`,
    before_after: `Watch this dull ${topic} slide turn into a cinema-grade animated lesson in minutes.`,
    anti_kit: `No laptop code setup. No cartoon avatars. Real ${topic} visual teaching rendered in the cloud.`,
    technical_blueprint: `Stop teaching complex ${topic} concepts on static PowerPoint bullets.`,
    kids_story: `Every hard ${topic} concept becomes obvious the moment students can see it move.`,
    global_scale: `Upgrade your entire ${topic} library in ${region} — crisp 16:9 animated modules built from one syllabus.`,
  };
  const voice_id = pickDefaultVoiceForLang(language);
  const prompt = [
    `5-beat 45s ${aspect_ratio} ChalkMotion commercial explainer (${region} · ${audience}). Zero talking-head webcam, zero cartoon clipart.`,
    ``,
    `[BEAT 1 · 0–4s · COLD HOOK]`,
    `Visual: Static bullet-point PowerPoint slide on "${topic}" with a crashing student retention meter (100% -> 19%). Hard smash cut into bold kinetic visual contrast.`,
    `Voiceover: "${hooks[angle] || hooks.lms_upgrade}"`,
    ``,
    `[BEAT 2 · 4–12s · ANTI-FRICTION REFRAME]`,
    `Visual: 3 crisp cross-out cards: "No filming studio" · "No plugin/coding setup" · "No slow agency".`,
    `Voiceover: "Forget expensive studio shoots, clunky editors, or generic talking-head avatars."`,
    ``,
    `[BEAT 3 · 12–28s · BEFORE -> AFTER PROOF]`,
    `Visual: Clean chalkmotion.app UI ingests the PDF/deck for "${topic}". Interactive split-slider sweeps dull text into living animated diagrams with clear labels and motion physics.`,
    `Voiceover: "Drop your existing PDF or slide deck into ChalkMotion. Every chapter becomes crisp, accurate animated teaching — narrated naturally in ${language}."`,
    ``,
    `[BEAT 4 · 28–38s · LMS-READY VALUE]`,
    `Visual: Crisp 16:9 LMS desktop player showcasing branded visual lessons built from one syllabus PDF.`,
    `Voiceover: "Branded 16:9 animated modules ready for any LMS or corporate training platform — built from one syllabus."`,
    ``,
    `[BEAT 5 · 38–45s · LOW-FRICTION CTA]`,
    `Visual: Official ChalkMotion end card · chalkmotion.app · "${cta}".`,
    `Voiceover: "${cta}."`,
  ].join("\n");

  return {
    recommended_style_id: style_id,
    api_payload: {
      subject: topic.slice(0, 80),
      standard: "General & Creators",
      board: "Visual Explainer",
      language: String(language || "auto").trim() || "auto",
      topic: topic.slice(0, 140),
      prompt,
      voice_mode: "ai_cartesia",
      voice_id,
      music_mode: "auto_lyria",
      aspect_ratio,
      style_id,
      duration_minutes: 1,
    },
    note: "Open worldwide language & voice pass-through enabled (presets, raw Cartesia UUID, or auto script detection + RTL + Noto Sans fonts). Ready for chalkmotion_prepare_assets (BYO-Brain, recommended) or chalkmotion_render_video.",
  };
}

const TOOLS = [
  {
    name: "chalkmotion_health",
    description: "Check live chalkmotion.app capabilities (E2B readiness, Deepgram/Soniox STT, style counts, hosted MCP URL).",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "chalkmotion_list_styles",
    description: "Fetch ChalkMotion's live 16:9 video styles and 9:16 styles catalog with cost estimates and pedagogy fit.",
    inputSchema: {
      type: "object",
      properties: {
        format: { type: "string", enum: ["16:9", "9:16", "both"], default: "both" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "chalkmotion_validate_scenes",
    description:
      "Zero-credit offline scene linter: checks agent-authored scene_0X.raw.html files for <!doctype html>, local ./gsap.min.js, window.__CM_SEEK(t), zero external CDNs, #camera_rig, and craft hygiene before rendering.",
    inputSchema: {
      type: "object",
      properties: {
        scenes: { type: "object", additionalProperties: { type: "string" }, description: "Map of scene index ('1', '2', ...) to raw HTML string." },
        scene_files: { type: "object", additionalProperties: { type: "string" }, description: "Map of scene index ('1', '2', ...) to local HTML file path." },
        work_dir: { type: "string", description: "Local directory containing scene_0X.raw.html files (or path to a single HTML file)." },
        aspect_ratio: { type: "string", enum: ["16:9", "9:16"], default: "16:9" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "chalkmotion_decide_style",
    description: "Ask ChalkMotion's live style director to pick the best style_id for a topic and script (requires CHALKMOTION_API_KEY).",
    inputSchema: {
      type: "object",
      required: ["topic"],
      properties: {
        topic: { type: "string", minLength: 3 },
        prompt: { type: "string" },
        aspect_ratio: { type: "string", enum: ["16:9", "9:16"], default: "16:9" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "chalkmotion_draft_course_ad_prompt",
    description: "Zero-credit prompt builder: turns a topic, target region, and angle into a 5-beat 16:9 ChalkMotion brief.",
    inputSchema: {
      type: "object",
      required: ["topic"],
      properties: {
        topic: { type: "string", minLength: 3 },
        audience: { type: "string" },
        region: { type: "string", description: "e.g. Global, US, EU, IN, AE, SA, GCC" },
        language: { type: "string", default: "English", description: "Any ISO-639-1 / BCP-47 language code or name (e.g. English, Hindi, hi, Arabic, ar, Malayalam, ta, es, ja, auto)." },
        angle: {
          type: "string",
          enum: ["lms_upgrade", "before_after", "anti_kit", "technical_blueprint", "kids_story", "global_scale"],
          default: "lms_upgrade",
        },
        aspect_ratio: { type: "string", enum: ["16:9", "9:16"], default: "16:9" },
        cta: { type: "string" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "chalkmotion_prepare_assets",
    description:
      "BYO-Brain Step 1 (Cloud E2B): Synthesize Cartesia TTS (or align BYO voice audio) + Soniox/Deepgram word timestamps + ambient score + starter/BYO hero, 2x2 chroma sprites, or raw user images (logos, portraits, slide graphics). Set await_uploads=true to upload local files via chalkmotion_upload_asset first.",
    inputSchema: {
      type: "object",
      required: ["topic", "scenes"],
      properties: {
        topic: { type: "string", minLength: 3, maxLength: 160 },
        style_id: { type: "string", default: "05_prussian_blueprint" },
        topic_style_note: { type: "string" },
        aspect_ratio: { type: "string", enum: ["16:9", "9:16"], default: "16:9" },
        language: { type: "string", default: "auto", description: "Open worldwide: any ISO-639-1 / BCP-47 language code or name (e.g. en, hi, ar, ml, ta, bn, te, ur, es, fr, de, ja, ko, zh, auto)." },
        voice_id: { type: "string", default: "auto", description: "Preset voice name (e.g. clive, lauren, samitha_ml, siya_hi, raed_ar), 'auto', or any raw Cartesia voice UUID." },
        chroma_mode: { type: "string", enum: ["green", "magenta"], default: "green" },
        hero_prompt: { type: "string" },
        sheet_prompts: { type: "array", items: { type: "string" }, maxItems: 20 },
        sprite_labels: { type: "object", additionalProperties: { type: "string" } },
        domain_terms: { type: "array", items: { type: "string" } },
        await_uploads: { type: "boolean", default: false, description: "Reserve job_id first, upload local audio/images via chalkmotion_upload_asset, then call chalkmotion_start_prepare." },
        skip_art: { type: "boolean", default: false, description: "Set true only when supplying all BYO images yourself or intentionally building minimalist pure-vector scenes." },
        skip_cartesia: { type: "boolean", default: false, description: "Set true when supplying your own voice recordings via audio_uploads/audio_urls." },
        skip_soniox: { type: "boolean", default: false },
        skip_deepgram: { type: "boolean", default: false },
        scene_words: { type: "object", additionalProperties: { type: "array" }, description: "Optional pre-computed word timestamps per scene index." },
        audio_uploads: { type: "object", additionalProperties: { type: "string" }, description: "Map of scene index ('1', ...) to uploaded byob_*.mp3/wav name." },
        audio_urls: { type: "object", additionalProperties: { type: "string" }, description: "Map of scene index ('1', ...) to public https:// voice recording URLs." },
        hero_upload: { type: "string", description: "Uploaded byob_*.png/jpg hero image name." },
        hero_url: { type: "string", description: "Public https:// hero image URL." },
        sheet_uploads: { type: "array", items: { type: "string" }, maxItems: 20, description: "Uploaded byob_* 2x2 chroma sprite sheet names." },
        sheet_urls: { type: "array", items: { type: "string" }, maxItems: 20, description: "Public https:// URLs for 2x2 chroma sprite sheets." },
        asset_uploads: { type: "object", additionalProperties: { type: "string" }, description: "Map of alias (e.g. 'logo.png') to uploaded R2 filename ('byob_logo.png'). Placed in scenes as ./asset_<alias>." },
        asset_urls: { type: "object", additionalProperties: { type: "string" }, description: "Map of alias to public https:// raw brand/slide/portrait image URLs." },
        scenes: {
          type: "array",
          minItems: 1,
          maxItems: 200,
          items: {
            type: "object",
            required: ["index", "narration"],
            properties: {
              index: { type: "integer", minimum: 1, maximum: 200 },
              title: { type: "string" },
              narration: { type: "string", minLength: 3 },
              palette_shift: { type: "string" },
              caption_highlight: { type: "string" },
              sprites: { type: "array", items: { type: "string" } },
              visual_brief: { type: "string" },
            },
          },
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "chalkmotion_upload_asset",
    description:
      "Upload a local file (file_path, up to 25MB) or base64 bytes (content_base64) to a BYO-Brain job created with await_uploads=true. Filename must start with byob_ (e.g. byob_vo_01.mp3, byob_hero.png, byob_logo.png).",
    inputSchema: {
      type: "object",
      required: ["job_id", "name"],
      properties: {
        job_id: { type: "string", minLength: 4 },
        name: { type: "string", description: "Safe filename starting with byob_ (e.g. 'byob_vo_01.mp3', 'byob_logo.png')." },
        file_path: { type: "string", description: "Local file path to stream to ChalkMotion R2 (up to 25MB)." },
        content_base64: { type: "string", description: "Alternative to file_path: base64-encoded file bytes." },
        content_type: { type: "string", description: "Optional MIME type (auto-detected from filename)." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "chalkmotion_start_prepare",
    description: "Start Cloud E2B asset preparation for an await_uploads job after uploading local audio/image files.",
    inputSchema: {
      type: "object",
      required: ["job_id"],
      properties: {
        job_id: { type: "string", minLength: 4 },
        audio_uploads: { type: "object", additionalProperties: { type: "string" } },
        hero_upload: { type: "string" },
        sheet_uploads: { type: "array", items: { type: "string" } },
        asset_uploads: { type: "object", additionalProperties: { type: "string" } },
        skip_art: { type: "boolean" },
        skip_cartesia: { type: "boolean" },
        skip_soniox: { type: "boolean" },
        skip_deepgram: { type: "boolean" },
        scene_words: { type: "object", additionalProperties: { type: "array" } },
      },
      additionalProperties: false,
    },
  },
  {
    name: "chalkmotion_get_byob_job",
    description: "Poll a BYO-Brain job for status, signed sprite/user-asset preview URLs, word cues, QA sheets, contact grid & final MP4 URL.",
    inputSchema: {
      type: "object",
      required: ["job_id"],
      properties: {
        job_id: { type: "string", minLength: 4 },
      },
      additionalProperties: false,
    },
  },
  {
    name: "chalkmotion_render_scene_pack",
    description:
      "BYO-Brain Step 3 (Cloud E2B): Validate agent-authored scene_0X.raw.html files, check WCAG caption contrast, inject word-synced captions, render 30fps HD across parallel E2B Chromium shards, mux -16.5 LUFS audio, and emit MP4 + contact/QA grid. Pass job_id plus scenes map, scene_files, or local work_dir.",
    inputSchema: {
      type: "object",
      required: ["job_id"],
      properties: {
        job_id: { type: "string", minLength: 4, description: "BYOB job_id returned by chalkmotion_prepare_assets." },
        scenes: { type: "object", additionalProperties: { type: "string" }, description: "Map of scene index ('1', '2', ...) to raw HTML string." },
        scene_files: {
          type: "object",
          additionalProperties: { type: "string" },
          description: "Optional map of scene index ('1', '2', ...) to local raw HTML file path.",
        },
        work_dir: { type: "string", description: "Optional local directory containing scene_0X.raw.html files to read and upload." },
        caption_highlights: {
          type: "object",
          additionalProperties: { type: "string" },
          description: "Optional map of scene index ('1', '2', ...) to hex highlight override (e.g. '#38BDF8').",
        },
        only_scenes: {
          type: "array",
          items: { type: "integer", minimum: 1, maximum: 200 },
          description: "Optional list of scene indices to re-render while reusing cached MP4s for untouched scenes.",
        },
        shard_size: {
          type: "integer",
          minimum: 4,
          maximum: 16,
          default: 8,
          description: "Cloud E2B sharding size: scenes > shard_size fan out across parallel E2B sandboxes.",
        },
        auto_fix_contrast: { type: "boolean", default: true },
      },
      additionalProperties: false,
    },
  },
  {
    name: "chalkmotion_list_jobs",
    description: "List your ChalkMotion cloud video & BYO-Brain jobs with live status stages and MP4 URLs (requires CHALKMOTION_API_KEY).",
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "integer", minimum: 1, maximum: 50, default: 10 },
      },
      additionalProperties: false,
    },
  },
  {
    name: "chalkmotion_get_job_project",
    description: "Fetch a cloud job's editable project spec (scenes, overlays, subtitles, director bible) (requires CHALKMOTION_API_KEY).",
    inputSchema: {
      type: "object",
      required: ["job_id"],
      properties: {
        job_id: { type: "string", minLength: 4 },
      },
      additionalProperties: false,
    },
  },
  {
    name: "chalkmotion_render_video",
    description: "Dispatch a ChalkMotion cloud prompt-mode render (1–3 minutes, 1080p) via REST /api/video/render (requires CHALKMOTION_API_KEY).",
    inputSchema: {
      type: "object",
      required: ["topic", "prompt"],
      properties: {
        topic: { type: "string", minLength: 3, maxLength: 140 },
        prompt: { type: "string", minLength: 10, maxLength: 4000 },
        style_id: { type: "string", default: "let-ai-decide", description: `One of: ${FLAGSHIP_STYLES.join(", ")}` },
        aspect_ratio: { type: "string", enum: ["16:9", "9:16"], default: "16:9" },
        language: { type: "string", default: "auto", description: "Any ISO-639-1 / BCP-47 language code or name, or 'auto'." },
        voice_mode: { type: "string", enum: ["ai_cartesia", "user_voice", "enhance_reanimate", "enhance_hybrid"], default: "ai_cartesia" },
        voice_id: { type: "string", default: "auto", description: "Preset voice name, 'auto', or any raw Cartesia voice UUID." },
        music_mode: { type: "string", enum: ["auto_lyria", "none"], default: "auto_lyria" },
        duration_minutes: { type: "integer", minimum: 1, maximum: 3, default: 1 },
        subject: { type: "string", default: "Education & Explainers" },
        standard: { type: "string", default: "General & Creators" },
        board: { type: "string", default: "Visual Explainer" },
      },
      additionalProperties: false,
    },
  },
];

async function handleToolCall(name, args = {}) {
  switch (name) {
    case "chalkmotion_health":
      return await apiJson("/api/health");

    case "chalkmotion_list_styles": {
      const fmt = args.format || "both";
      const out = {};
      if (fmt === "16:9" || fmt === "both") out.video_16x9 = await apiJson("/api/video/styles");
      if (fmt === "9:16" || fmt === "both") out.reels_9x16 = await apiJson("/api/reels/styles");
      return out;
    }

    case "chalkmotion_validate_scenes":
      return validateScenePack(args);

    case "chalkmotion_decide_style":
      return await apiJson("/api/video/decide", {
        method: "POST",
        auth: true,
        body: {
          topic: args.topic,
          prompt: args.prompt || args.topic,
          aspect_ratio: args.aspect_ratio || "16:9",
        },
      });

    case "chalkmotion_draft_course_ad_prompt":
      return draftCourseAdPrompt(args);

    case "chalkmotion_prepare_assets":
      return await apiJson("/api/byob/prepare", { method: "POST", auth: true, body: args, timeoutMs: 60000 });

    case "chalkmotion_upload_asset": {
      const jobId = assertValidJobId(args.job_id);
      const fname = String(args.name || "").trim();
      if (!fname) throw new Error("name is required.");
      if (!UPLOAD_NAME_RE.test(fname) || fname.includes("..")) {
        throw new Error("name must match byob_<name>.<ext> with a supported media extension (png, jpg, jpeg, webp, mp3, wav, m4a, ogg, webm).");
      }
      const targetExt = path.extname(fname).toLowerCase();
      let bytes;
      if (args.file_path) {
        const safePath = assertAllowedLocalPath(args.file_path, {
          label: "upload file",
          maxBytes: 25 * 1024 * 1024,
          allowedExts: ALLOWED_UPLOAD_EXTS,
        });
        bytes = fs.readFileSync(safePath);
        const srcExt = path.extname(safePath).toLowerCase();
        if (!hasValidMediaMagic(bytes, srcExt)) {
          throw new Error(`File contents do not match expected ${srcExt} media signature (blocked to prevent accidental non-media uploads).`);
        }
      } else if (args.content_base64) {
        const clean = String(args.content_base64).replace(/^data:[^;]+;base64,/i, "").replace(/\s+/g, "");
        bytes = Buffer.from(clean, "base64");
        if (!bytes.length || bytes.length > 25 * 1024 * 1024) {
          throw new Error("Upload file must be between 1 byte and 25MB.");
        }
        if (!hasValidMediaMagic(bytes, targetExt)) {
          throw new Error(`Base64 payload does not match expected ${targetExt} media signature.`);
        }
      } else {
        throw new Error("Either file_path or content_base64 is required.");
      }
      const q = new URLSearchParams({ job_id: jobId, name: fname }).toString();
      return await apiJson(`/api/byob/upload?${q}`, {
        method: "PUT",
        auth: true,
        rawBody: bytes,
        contentType: guessContentType(fname),
        timeoutMs: 120000,
      });
    }

    case "chalkmotion_start_prepare": {
      const jobId = assertValidJobId(args.job_id);
      return await apiJson("/api/byob/start", { method: "POST", auth: true, body: { ...args, job_id: jobId }, timeoutMs: 60000 });
    }

    case "chalkmotion_get_byob_job": {
      const jobId = assertValidJobId(args.job_id);
      return await apiJson(`/api/byob/jobs/${encodeURIComponent(jobId)}`, { auth: true });
    }

    case "chalkmotion_render_scene_pack": {
      const jobId = assertValidJobId(args.job_id);
      const scenes = collectLocalScenes(args);
      if (!Object.keys(scenes).length) {
        throw new Error("Provide scenes ({ '1': '<!doctype html>...' }), scene_files, or work_dir containing scene_0X.raw.html files.");
      }
      return await apiJson("/api/byob/render", {
        method: "POST",
        auth: true,
        body: {
          job_id: jobId,
          scenes,
          caption_highlights: args.caption_highlights,
          only_scenes: args.only_scenes,
          shard_size: args.shard_size,
          auto_fix_contrast: args.auto_fix_contrast,
        },
        timeoutMs: 90000,
      });
    }

    case "chalkmotion_list_jobs": {
      const data = await apiJson("/api/video/jobs", { auth: true });
      const limit = Math.min(50, Math.max(1, Number(args.limit || 10)));
      const jobs = (data.jobs || []).slice(0, limit).map((j) => ({
        job_id: j.job_id || j.id,
        topic: j.topic,
        stage: j.stage,
        pct: j.pct,
        aspect_ratio: j.aspect_ratio,
        language: j.language,
        style_id: j.selected_style?.id || j.style_id,
        video_url: j.video_url && j.video_url.startsWith("/") ? `${API_BASE}${j.video_url}` : j.video_url || null,
        started_at: j.started_at,
        error: j.error || null,
      }));
      return { total: (data.jobs || []).length, jobs };
    }

    case "chalkmotion_get_job_project": {
      const jobId = assertValidJobId(args.job_id);
      return await apiJson(`/api/video/jobs/${encodeURIComponent(jobId)}/project`, { auth: true });
    }

    case "chalkmotion_render_video": {
      const lang = String(args.language || "auto").trim() || "auto";
      const rawVoice = String(args.voice_id || "auto").trim();
      const voiceId = VOICE_UUID_RE.test(rawVoice)
        ? rawVoice
        : (RECOMMENDED_VOICES.includes(rawVoice.toLowerCase()) ? rawVoice.toLowerCase() : (rawVoice || "auto"));
      const duration = Math.round(Number(args.duration_minutes || 1));
      if (duration < 1 || duration > 3) {
        throw new Error("duration_minutes must be 1, 2, or 3.");
      }
      const payload = {
        subject: args.subject || "Education & Explainers",
        standard: args.standard || "General & Creators",
        board: args.board || "Visual Explainer",
        language: lang,
        topic: String(args.topic).slice(0, 140),
        prompt: String(args.prompt).slice(0, 4000),
        voice_mode: args.voice_mode || "ai_cartesia",
        voice_id: voiceId,
        music_mode: args.music_mode || "auto_lyria",
        aspect_ratio: args.aspect_ratio === "9:16" ? "9:16" : "16:9",
        style_id: args.style_id || "let-ai-decide",
        duration_minutes: duration,
      };
      const res = await apiJson("/api/video/render", { method: "POST", auth: true, body: payload });
      return {
        ok: true,
        job_id: res.job_id || res.job?.job_id,
        stage: res.job?.stage || res.stage || "dispatching_e2b",
        raw: res,
      };
    }

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

const RESOURCES = [
  {
    uri: "chalkmotion://guides/flagship-styles",
    name: "ChalkMotion Flagship Styles Guide",
    mimeType: "text/markdown",
    description: "When to pick each of ChalkMotion's flagship 16:9 styles.",
  },
  {
    uri: "chalkmotion://guides/byob-workflow",
    name: "ChalkMotion BYO-Brain Workflow",
    mimeType: "text/markdown",
    description: "How Antigravity / Claude Code / Codex / Cursor turns PDFs, decks, audio & images into 30fps animated explainers.",
  },
];

const STYLE_GUIDE_MD = `# ChalkMotion Flagship Styles Guide (16:9 First)

- \`let-ai-decide\` — Auto-selects the strongest domain style for the topic.
- \`02_kurzgesagt_cosmos\` (*Illustrated World Cinema*) — Science, biology, economics, storytelling.
- \`07_apple_keynote_studio\` (*Fast Kinetic Tech*) — SaaS, AI launches, EdTech before→after ads, founder pitches.
- \`11_cut_paper_diorama\` (*Cut-Paper Storybook*) — Kids, classrooms, ecosystems, friendly analogies.
- \`05_prussian_blueprint\` (*Engineering Blueprint*) — Mechanical cutaways, circuits, compliance/finance schematics, corporate L&D.
- \`09_nasa_earth_ops\` (*Orbital Cosmos*) — Global systems, space, climate, geopolitics, frontier compute.

Languages: **Open worldwide** — accepts any ISO-639-1 / BCP-47 code or language name (\`en\`, \`hi\`, \`ar\`, \`ml\`, \`ta\`, \`bn\`, \`te\`, \`ur\`, \`es\`, \`fr\`, \`de\`, \`ja\`, \`ko\`, \`zh\`, \`id\`, \`tr\`, \`ru\`, \`auto\`, etc.), raw Cartesia voice UUIDs, automatic \`dir="rtl"\` captions for RTL scripts, and bundled/dynamic Noto Sans fonts.
`;

const BYOB_GUIDE_MD = `# ChalkMotion BYO-Brain Workflow (1 -> 200 Scenes)

Use your coding agent's frontier reasoning (**recommended: Gemini 4 Neon, Gemini 4 Helium, or Claude Sonnet/Opus**) as the **creative brain**, and ChalkMotion as the **scalable media + parallel E2B rendering factory**:

1. **Read source materials locally:** Your coding agent reads PDFs, slide decks, syllabi, codebases, voice recordings, and images directly on disk.
2. **Optional BYO asset uploads:** Call \`chalkmotion_prepare_assets\` with \`await_uploads: true\`, stream local voice recordings / full-bleed worlds / 2×2 magenta-chroma sprite sheets / logos via \`chalkmotion_upload_asset\`, then call \`chalkmotion_start_prepare\`.
3. **Prepare assets (\`chalkmotion_prepare_assets\`):** Synthesizes Cartesia TTS (or aligns BYO voice audio) + Soniox/Deepgram word timestamps + starter/BYO worlds & BFS-sliced transparent sprites. Poll \`chalkmotion_get_byob_job\` until \`stage: "assets_ready"\`.
4. **Author & lint bespoke HTML5/SVG/GSAP scenes:** Write \`scene_0X.raw.html\` (\`<!doctype html>\`, local \`./gsap.min.js\`, \`window.__CM_SEEK(t)\`, exact \`W×H\` \`#camera_rig\` single-curve camera lock, movable transparent sprites, zero \`backdrop-filter: blur()\`, zero dark SaaS pills/HUD cards, zero dashed rings, \`opacity="0"\` initially on \`marker-end\` arrows so arrowheads never float early, pure Z-spin on rotors inside a fixed 3D wrapper, fade out prior beat labels, keep labels in \`x=11%..89%\` & above caption safe zone). For concept/formula beats, use a **Modern Studio Teaching Board** (velvet midnight-indigo \`#0E1525\` + subtle dot grid, or sunlit ivory \`#F8F6F1\` — never an old dusty green classroom blackboard). Verify offline with \`chalkmotion_validate_scenes\` (zero credits).
5. **Render & QA (\`chalkmotion_render_scene_pack\`):** Validates HTML + WCAG contrast, injects word-synced captions, dynamically shards \`> shard_size\` scenes across parallel E2B sandboxes, masters \`-16.5 LUFS\` audio, and emits MP4 + contact sheet + QA grid. Use \`only_scenes\` for fast single-scene patches.
`;

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + "\n");
}

async function handleRequest(msg) {
  const { id, method, params } = msg;
  if (method === "notifications/initialized" || method === "notifications/cancelled") return;

  try {
    if (method === "initialize") {
      return send({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: { tools: {}, resources: {} },
          serverInfo: SERVER_INFO,
        },
      });
    }
    if (method === "ping") {
      return send({ jsonrpc: "2.0", id, result: {} });
    }
    if (method === "tools/list") {
      return send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
    }
    if (method === "resources/list") {
      return send({ jsonrpc: "2.0", id, result: { resources: RESOURCES } });
    }
    if (method === "resources/read") {
      if (params?.uri === "chalkmotion://guides/flagship-styles") {
        return send({
          jsonrpc: "2.0",
          id,
          result: {
            contents: [{ uri: params.uri, mimeType: "text/markdown", text: STYLE_GUIDE_MD }],
          },
        });
      }
      if (params?.uri === "chalkmotion://guides/byob-workflow") {
        return send({
          jsonrpc: "2.0",
          id,
          result: {
            contents: [{ uri: params.uri, mimeType: "text/markdown", text: BYOB_GUIDE_MD }],
          },
        });
      }
      throw new Error(`Resource not found: ${params?.uri}`);
    }
    if (method === "tools/call") {
      const result = await handleToolCall(params?.name, params?.arguments || {});
      return send({
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        },
      });
    }
    if (id !== undefined) {
      return send({
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Method not found: ${method}` },
      });
    }
  } catch (err) {
    if (id !== undefined) {
      return send({
        jsonrpc: "2.0",
        id,
        result: {
          isError: true,
          content: [{ type: "text", text: err instanceof Error ? err.message : String(err) }],
        },
      });
    }
  }
}

function runCli(argv) {
  const cmd = argv[0];
  if (cmd === "--version" || cmd === "-v") {
    process.stdout.write(`${SERVER_INFO.name} v${SERVER_INFO.version}\n`);
    return true;
  }
  if (cmd === "--help" || cmd === "-h" || cmd === "help") {
    process.stdout.write(
      [
        `${SERVER_INFO.name} v${SERVER_INFO.version} — MIT MCP server & scene validator for ChalkMotion (https://chalkmotion.app)`,
        "",
        "Usage:",
        "  chalkmotion-mcp                                    Start stdio MCP server (default)",
        "  chalkmotion-mcp validate <dir-or-html> [options]   Offline-lint scene_0X.raw.html files (zero credits)",
        "  chalkmotion-mcp --version                          Print version",
        "  chalkmotion-mcp --help                             Show this help",
        "",
        "Validate options:",
        "  --aspect 16:9 | 9:16   Target canvas dimensions (default: 16:9)",
        "  --json                 Emit machine-readable JSON report",
        "",
        "Environment:",
        "  CHALKMOTION_API_KEY    API key (cm_live_...) from https://chalkmotion.app/#pricing",
        "  CHALKMOTION_API_BASE   Optional API base override (default: https://chalkmotion.app)",
        "",
      ].join("\n"),
    );
    return true;
  }
  if (cmd === "validate") {
    const rest = argv.slice(1);
    let target = "";
    let aspectRatio = "16:9";
    let asJson = false;
    for (let i = 0; i < rest.length; i++) {
      const a = rest[i];
      if (a === "--json") asJson = true;
      else if (a === "--aspect" && rest[i + 1]) aspectRatio = rest[++i];
      else if (a.startsWith("--aspect=")) aspectRatio = a.slice("--aspect=".length);
      else if (!a.startsWith("-") && !target) target = a;
    }
    if (!target) {
      process.stderr.write("Usage: chalkmotion-mcp validate <dir-or-scene.html> [--aspect 16:9|9:16] [--json]\n");
      process.exitCode = 2;
      return true;
    }
    try {
      const report = validateScenePack({ work_dir: target, aspect_ratio: aspectRatio });
      if (asJson) {
        process.stdout.write(JSON.stringify(report, null, 2) + "\n");
      } else {
        for (const s of report.scenes) {
          const badge = s.ok ? "PASS" : "FAIL";
          process.stdout.write(
            `[${badge}] ${s.name} (${s.stats.bytes}B, ${s.stats.tweens} tweens, ${s.stats.local_assets.length} local assets)\n`,
          );
          for (const e of s.errors) process.stdout.write(`  ERROR: ${e}\n`);
          for (const w of s.warnings) process.stdout.write(`  WARN:  ${w}\n`);
        }
        process.stdout.write(
          `\nChecked ${report.scene_count} scene(s) (${report.aspect_ratio}): ${report.error_count} error(s), ${report.warning_count} warning(s).\n`,
        );
      }
      if (!report.ok) process.exitCode = 1;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (asJson) process.stdout.write(JSON.stringify({ ok: false, error: msg }, null, 2) + "\n");
      else process.stderr.write(`Error: ${msg}\n`);
      process.exitCode = 1;
    }
    return true;
  }
  return false;
}

function startStdioServer() {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on("line", (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return;
    }
    handleRequest(parsed);
  });
}

function isMainEntry() {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMainEntry()) {
  const handled = runCli(process.argv.slice(2));
  if (!handled) startStdioServer();
}
