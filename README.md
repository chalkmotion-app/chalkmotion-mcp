> [!WARNING]
> **This package was retired on 31 December 2026.**
> The hosted ChalkMotion MCP server at `https://chalkmotion.app/mcp`, its API keys and BYO-Brain rendering have been switched off, so `chalkmotion-mcp` can no longer generate assets or start renders. The offline `validate` command still runs.
> ChalkMotion is now a web app that turns a lesson into a narrated chalkboard video: **https://chalkmotion.app**
>
> Everything below is kept for reference only.

# ChalkMotion MCP Server (`chalkmotion-mcp`)

[![npm version](https://img.shields.io/npm/v/chalkmotion-mcp.svg)](https://www.npmjs.com/package/chalkmotion-mcp)
[![CI](https://github.com/chalkmotion-app/chalkmotion-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/chalkmotion-app/chalkmotion-mcp/actions/workflows/ci.yml)
[![Glama MCP Server](https://glama.ai/mcp/servers/chalkmotion-app/chalkmotion-mcp/badge)](https://glama.ai/mcp/servers/chalkmotion-app/chalkmotion-mcp)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Node.js >= 22](https://img.shields.io/badge/node-%3E%3D22.0.0-brightgreen.svg)](https://nodejs.org)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-success.svg)](#)

Zero-dependency **MIT** Model Context Protocol (MCP) server, coding-agent skill, and offline HTML5/GSAP scene validator for **[ChalkMotion](https://chalkmotion.app)**.

Turn **any codebase, product brief, pitch deck, PDF, or syllabus** into 30fps animated videos (**SaaS product launches, feature demos, architecture walkthroughs, pitch explainers, and interactive courses**) directly from **Antigravity, Claude Code, Cursor, Codex, Windsurf, or Claude Desktop** — **bring your own frontier brain (recommended: Gemini 4 Neon, Gemini 4 Helium, or Claude Sonnet/Opus)** to choreograph bespoke illustrated worlds, movable 2×2 transparent sprites, and sleek modern studio teaching boards while ChalkMotion's cloud engine handles voiceover, word-synced captions, and parallel Chromium rendering.

> **Open-Source vs Cloud Engine:** This repository (`chalkmotion-mcp`, the offline `validate` CLI, and `skills/chalkmotion/SKILL.md`) is 100% MIT-licensed with zero runtime dependencies. Public tools (`chalkmotion_health`, `chalkmotion_list_styles`, `chalkmotion_draft_course_ad_prompt`, `chalkmotion_validate_scenes`) and `npx chalkmotion-mcp validate` run free with zero credits. Asset generation and parallel 30fps Chromium rendering run on ChalkMotion's managed cloud backend (`https://chalkmotion.app`), requiring a `cm_live_...` API key.

<p align="center">
  <a href="https://github.com/chalkmotion-app/chalkmotion-mcp/releases/download/v1.2.0/chalkmotion-mcp-launch-demo.mp4">
    <img src="./assets/demo-preview.gif" alt="ChalkMotion MCP — Flat PDF to 30fps Animated Explainer Demo" width="720" />
  </a>
  <br />
  <sub><em>Before → After: flat textbook PDF turned into a 30fps illustrated HTML5/SVG/GSAP animated explainer via ChalkMotion BYO-Brain (<a href="https://github.com/chalkmotion-app/chalkmotion-mcp/releases/download/v1.2.0/chalkmotion-mcp-launch-demo.mp4">watch full 30fps HD MP4 with voiceover</a>).</em></sub>
</p>

---

## How BYO-Brain Works (Recommended Brains: Gemini 4 Neon · Gemini 4 Helium · Claude)

Why BYO-Brain? Frontier reasoning models (**Gemini 4 Neon**, **Gemini 4 Helium**, or **Claude Sonnet/Opus**) choreograph cinema-grade SVG/GSAP motion, physical 2×2 transparent sprite animations, and sleek modern studio teaching boards at **\$0 extra LLM cost on ChalkMotion's side** — you bring your coding agent's brain, and ChalkMotion handles audio, sprite slicing, validation, and 30fps parallel Chromium rendering:

```text
Local PDF / Codebase / Deck
        │
        ▼  1. Your frontier coding agent (Gemini 4 Neon / Helium / Claude) reads source material locally
chalkmotion_prepare_assets (+ optional chalkmotion_upload_asset)
        │  -> Cartesia TTS (or BYO voice) + Soniox/Deepgram word timestamps + full-bleed worlds + 2×2 BFS transparent sprites
        ▼  2. Your coding agent authors bespoke scene_0X.raw.html (1:1 #camera_rig, moving sprites, Modern Studio Teaching Board)
chalkmotion_validate_scenes  (free, offline craft & determinism linter)
        │
        ▼  3. Cloud parallel Chromium frame-stepping + WCAG contrast + word-synced captions + -16.5 LUFS mix
chalkmotion_render_scene_pack -> 30fps HD MP4 + contact/QA grid
```

---

## Quick Start (1 Minute)

1. Sign in at **[chalkmotion.app/#pricing](https://chalkmotion.app/#pricing)** and create an API key (`cm_live_...`) under **MCP / API Keys**.
2. Connect using **Hosted Streamable HTTP** (zero install) **or** the **local stdio bridge** (`npx -y chalkmotion-mcp`, recommended when uploading local files up to 25 MB or reading local `work_dir` scene folders).

### Option A: Hosted Streamable HTTP (Zero Install)

```json
{
  "mcpServers": {
    "chalkmotion": {
      "url": "https://chalkmotion.app/mcp",
      "headers": {
        "Authorization": "Bearer cm_live_your_key_here"
      }
    }
  }
}
```

### Option B: Local stdio Bridge (`npx -y chalkmotion-mcp`)

Works in **Cursor**, **Antigravity**, **Windsurf**, **Codex**, and **Claude Desktop** (supports direct `file_path` uploads up to 25 MB and automatic `work_dir` scene discovery):

```json
{
  "mcpServers": {
    "chalkmotion": {
      "command": "npx",
      "args": ["-y", "chalkmotion-mcp"],
      "env": {
        "CHALKMOTION_API_KEY": "cm_live_your_key_here"
      }
    }
  }
}
```

### Claude Code (One-Liner)

```bash
claude mcp add chalkmotion -e CHALKMOTION_API_KEY=cm_live_your_key_here -- npx -y chalkmotion-mcp
```

Or connect directly via Hosted Streamable HTTP:

```bash
claude mcp add --transport http chalkmotion https://chalkmotion.app/mcp \
  --header "Authorization: Bearer cm_live_your_key_here"
```

### Install the Coding Agent Skill

Give your coding agent the exact HTML5/SVG/GSAP craft contract (`window.__CM_SEEK(t)`, illustrated worlds, caption safe zones, anti-slide-deck rules):

```bash
npx skills add chalkmotion-app/chalkmotion-mcp
```

Or copy [`skills/chalkmotion/SKILL.md`](./skills/chalkmotion/SKILL.md) directly into `.claude/skills/chalkmotion/`, `.cursor/skills/chalkmotion/`, or your Antigravity skills folder.

---

## Free Offline Scene Validator CLI (Zero API Key)

Lint any agent-authored `scene_0X.raw.html` file or directory locally before spending render credits:

```bash
npx -y chalkmotion-mcp validate ./examples/scene_01.raw.html
npx -y chalkmotion-mcp validate ./my-scenes --aspect 16:9 --json
```

Checks:
- `<!doctype html>` declaration and local `<script src="./gsap.min.js"></script>`
- Deterministic `window.__CM_SEEK(t)` seek hook + `window.__CM_SEEK(0)` initial pose
- Zero external `<script>` / `<link>` CDNs (guaranteed deterministic offline Chromium capture)
- `#camera_rig` container, `backdrop-filter` hazard check, canvas dimensions, tween count, and local asset references

---

## MCP Tools Reference

| Tool | Auth | Purpose |
| :--- | :---: | :--- |
| `chalkmotion_health` | Public (Free) | Check live capabilities (E2B readiness, STT, style counts, hosted MCP URL) |
| `chalkmotion_list_styles` | Public (Free) | Browse 16:9 & 9:16 styles, swatches, and cost estimates |
| `chalkmotion_draft_course_ad_prompt` | Public (Free) | Zero-credit 5-beat 16:9 brief builder across worldwide languages |
| `chalkmotion_validate_scenes` | Public (Free) | Offline HTML5/SVG/GSAP determinism & craft linter before rendering |
| `chalkmotion_prepare_assets` | API Key | Step 1: Cartesia TTS (or BYO voice) + word timestamps + starter/BYO art (`await_uploads: true` to upload files first) |
| `chalkmotion_upload_asset` | API Key | Stream local voice recordings, hero images, 2×2 sprite sheets, or logos (`file_path` up to 25 MB or `content_base64`) |
| `chalkmotion_start_prepare` | API Key | Kick off cloud asset prep after uploading BYO files |
| `chalkmotion_get_byob_job` | API Key | Poll status, signed preview URLs, word cues, QA grid & final MP4 URL |
| `chalkmotion_render_scene_pack` | API Key | Step 3: WCAG contrast check, word-synced captions, parallel 30fps HD Chromium render, `-16.5 LUFS` audio master |
| `chalkmotion_decide_style` | API Key | Ask the style director to recommend the strongest `style_id` |
| `chalkmotion_list_jobs` | API Key | List BYO-Brain jobs with stage and MP4 URLs |
| `chalkmotion_get_job_project` | API Key | Inspect a rendered job's editable project spec |

### MCP Resources
- `chalkmotion://guides/flagship-styles` — When to pick each 16:9 flagship style
- `chalkmotion://guides/byob-workflow` — End-to-end 1 → 200 scene BYO-Brain craft workflow

---

## How PDFs, Voice & Illustrated Worlds Work

- **PDFs / Slide Decks / Codebases:** Your coding agent reads local PDFs, PPTX, DOCX, Markdown, or source files directly (and rasterizes key pages locally if needed), then structures teaching beats for `chalkmotion_prepare_assets`.
- **Voice (Worldwide):** Use ChalkMotion's worldwide Cartesia voices (`voice_id: "auto"`, preset name, or any raw Cartesia voice UUID — with automatic RTL captions and Noto Sans fonts) **or** upload your own per-scene voice recordings (`skip_cartesia: true`, `audio_uploads` / `audio_urls`).
- **Illustrated Worlds & Assets:** Illustrated full-bleed worlds + 2×2 chroma-sliced sprites are enabled by default (via ChalkMotion's managed starter pool or your own uploaded imagery via `hero_upload`, `sheet_uploads`, `asset_uploads`). Only set `skip_art: true` when supplying all visual assets yourself or intentionally authoring minimalist pure-vector scenes.

---

## Examples

See [`examples/`](./examples/) for starter prompts and a valid [`scene_01.raw.html`](./examples/scene_01.raw.html) you can lint immediately with:

```bash
npm run validate:example
```

---

## Troubleshooting

- **Node version error:** `chalkmotion-mcp` requires **Node.js >= 22.0.0** (uses built-in `fetch` and `AbortSignal.timeout` with zero external packages). Check with `node -v`.
- **Missing API key / 401:** Generate a `cm_live_...` key at [chalkmotion.app/#pricing](https://chalkmotion.app/#pricing) and set `CHALKMOTION_API_KEY` in your MCP client's `env` block.
- **Upload rejected:** Asset upload names must start with `byob_` (e.g., `byob_logo.png`, `byob_vo_01.mp3`) and be ≤ 25 MB.

---

## Try Online & Inspect Tools (Glama)

You can browse `chalkmotion-mcp`'s tool schemas, check its quality score, or test public tools online using the [MCP Inspector](https://glama.ai/mcp/inspector) via our official [Glama MCP server listing](https://glama.ai/mcp/servers/chalkmotion-app/chalkmotion-mcp):

<a href="https://glama.ai/mcp/servers/chalkmotion-app/chalkmotion-mcp">
  <img width="380" height="200" src="https://glama.ai/mcp/servers/chalkmotion-app/chalkmotion-mcp/badge" alt="ChalkMotion MCP Server" />
</a>

---

## Development & Tests

```bash
npm test
npm run validate:example
```

- Security policy: [SECURITY.md](./SECURITY.md)
- Contributing guide: [CONTRIBUTING.md](./CONTRIBUTING.md)
- Agent-readable index: [llms.txt](./llms.txt)
- License: **[MIT](./LICENSE)**
