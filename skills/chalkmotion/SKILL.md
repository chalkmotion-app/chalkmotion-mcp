---
name: chalkmotion
description: Turn codebases, PDFs, slide decks, syllabi, voice recordings, and images into 30fps animated 16:9 explainer videos using ChalkMotion MCP (chalkmotion.app) — your coding agent acts as the creative brain while ChalkMotion handles TTS/word-sync, illustrated assets, and parallel cloud Chromium rendering.
---

# ChalkMotion BYO-Brain Studio Skill (16:9 First · Recommended Brains: Gemini 4 Neon / Gemini 4 Helium)

Use the `chalkmotion` MCP tools whenever the user wants to plan, author, lint, render, or iterate on animated explainer videos. Default to **`16:9` landscape (`1280×720`)** unless `9:16` is explicitly requested. For cinema-grade 10/10 motion choreography, run your coding agent on a frontier brain (**Gemini 4 Neon**, **Gemini 4 Helium**, or **Claude Sonnet/Opus**).

## Step 0: Ingest Local Source Material (Agent Brain)
- If the user provides a **codebase, PDF, slide deck (`.pptx`/`.pdf`), or syllabus**, read it locally first using your file/shell tools. For visual slides with diagrams or equations, render key pages to PNG locally (e.g., via `pdftoppm` or PyMuPDF) so you can inspect them and design true before→after visual transformations.
- Extract the core teaching beats, exact domain terminology (`domain_terms`), and visual mechanisms — never copy bullet lists verbatim into slides.

## Step 1: Prepare Audio, Word-Sync & Illustrated Worlds (Default — Never Bare Coded Backgrounds)
1. **Check styles & health (free):** call `chalkmotion_health` or `chalkmotion_list_styles`.
2. **Illustrated Worlds Are Mandatory by Default (NO bare coded CSS/SVG gradient backgrounds):**
   - Every scene MUST have a rich full-bleed painted/illustrated background (`art_01_fullbleed.png` and/or per-scene `asset_bg_s2.png`, `asset_bg_s3.png`, …) paired with illustrated 2×2 chroma-sliced foreground sprites (`sprite_01.png`..`sprite_08.png`) and precision SVG/GSAP motion mechanisms.
   - **Never set `skip_art: true`** unless you are supplying all BYO visual assets yourself or the user explicitly asks for minimalist pure-vector diagrams. Bare circles/boxes on a flat CSS gradient look cheap — combine real illustrated worlds with animated SVG physics.
   - **3-Tier Art & Voice Waterfall:**
     - *Tier 1 (BYO assets — zero extra API key):* Use your coding agent's built-in image generator or user-supplied imagery/voice recordings -> call `chalkmotion_prepare_assets` with `await_uploads: true` -> upload files via `chalkmotion_upload_asset` -> call `chalkmotion_start_prepare`.
     - *Tier 2 (Managed starter pool):* Pass `hero_prompt` + `sheet_prompts` (2×2 chroma sheets) and let ChalkMotion generate the full-bleed hero + BFS-sliced sprites alongside Cartesia TTS + Soniox/Deepgram word timestamps.
     - *Tier 3 (Optional BYO voice):* Pass `skip_cartesia: true` + `audio_uploads`/`audio_urls` when using custom voice recordings.
3. **Poll:** call `chalkmotion_get_byob_job` until `stage === "assets_ready"`, then visually inspect every signed preview URL (`hero_preview_url`, sprite previews, `user_assets`) before authoring HTML.

## Step 2: Author & Lint Bespoke HTML5/SVG/GSAP Scenes
Write each scene (`scene_01.raw.html`, `scene_02.raw.html`, …) obeying this strict craft contract:
- **Anti-Slide-Deck Rule:** Never output dark-navy SaaS slide-deck boxes, top-left pill chips, `01/04 · 1280×720` debug counters, or static clipart next to bullet text. Animate real visual mechanisms stroke-by-stroke synced to the spoken `word_cues`.
- Self-contained `<!doctype html> ... </html>` with `<script src="./gsap.min.js"></script>` ONLY (zero external CDNs).
- Fixed canvas `1280×720` (or `1080×1920` for `9:16`) with exact `W×H` `#camera_rig` (`inset: 0; width: 1280px; height: 720px;` — NEVER `inset: -9%` or `width: 118%`, `scale >= 1.04`, zero `backdrop-filter: blur()`). Mount the background illustration, foreground sprites, AND `<svg id="world_svg" viewBox="0 0 W H">` as direct 1:1 siblings INSIDE `#camera_rig` using ONE continuous silky-smooth camera drift (zero mid-scene hitch!).
- **Pure Editorial Motion & Modern Studio Teaching Board (Zero Cheap SaaS HTML):** NEVER render dark-navy rounded pill capsules (`• LABEL`), corner telemetry HUD cards, awkward off-center dashed rings, or thin 1–2px dashed lines. Use vivid sweeping volumetric light shafts, bold `6–10px` luminous ribbon arrows with filled tapered arrowheads + soft glow auras, bright streaming orbs, and clean boxless drop-shadowed editorial SVG typography (`26–34px` Title Case, kept within `x=11%..89%` so camera zoom never clips letters, fading out earlier beat labels before revealing new labels in the same band).
- **SVG/GSAP Micro-Craft Rules:** (1) Initialize every arrow `<path>` with `marker-end` at `opacity="0"` and fade to `opacity: 1` right as `strokeDashoffset` begins drawing so orphan arrowheads never float early; (2) Spin wheels/rotors using pure Z-axis `rotation` inside a stationary 3D perspective wrapper (never `rotateY` coin-flip).
- **Modern Studio Teaching Board (`scene_kind: "chalkboard"`):** For core mechanism/equation beats, use a **sleek modern studio teaching board** (velvety obsidian-indigo slate `#0E1525` with hairline architectural dot grid, or sunlit ivory `#F8F6F1` for light styles — NEVER an old dusty green wooden classroom blackboard), hosting crisp floating illustrated sprites on 100% empty space with bold live-drawn arrows and animated color-coded equations.
- Keep bottom caption safe zone clear (`y=585..720` for 16:9; `y=1510..1920` for 9:16).
- Reference prepared local files as `./art_01_fullbleed.png`, `./sprite_01.png`, and `./asset_<alias>`.
- 55–85 GSAP tweens on `const tl = gsap.timeline({ paused: true });` pinned to exact scene `duration_sec`, exposing:
  `window.__CM_SEEK = (t) => { tl.time(Math.max(0, Math.min(DUR, t)), false); }; window.__CM_SEEK(0);`
- Wrap `<g transform="translate(X,Y)">` in an inner `<g id="...">` before animating `x`/`y`.
- **Pre-flight lint (free):** Run `chalkmotion_validate_scenes` (or `npx chalkmotion-mcp validate <work_dir>`) to catch missing `__CM_SEEK`, external CDNs, or craft issues with zero credits before rendering.

## Step 3: Render & Single-Pass Visual QA
- Call `chalkmotion_render_scene_pack` with `job_id` + `scenes` (or `work_dir`). Scenes `> shard_size` (`8`) automatically fan out across parallel cloud render sandboxes.
- Inspect the returned `grid_url` / `grid_jpg` **once**. If any scene needs a fix, edit only that scene and re-render with `only_scenes: [N]` (reuses untouched scene MP4s and charges only 1 min).

## Style Defaults
- SaaS / AI / EdTech before→after explainers: `07_apple_keynote_studio`
- Science / Biology / Storytelling: `02_kurzgesagt_cosmos`
- Engineering / Finance / Compliance / Corporate L&D: `05_prussian_blueprint`
- Kids / Classrooms / Analogies: `11_cut_paper_diorama`
- Global systems / Space / Geopolitics: `09_nasa_earth_ops`
