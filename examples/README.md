# ChalkMotion MCP Examples

Copy any of these prompts directly into **Claude Code, Cursor, Antigravity, Codex, or Windsurf** once `chalkmotion-mcp` and `skills/chalkmotion/SKILL.md` are installed.

## 1. SaaS Launch Video Straight From Your Codebase (`07_apple_keynote_studio`)

> Read this repository (`README.md`, landing page copy, and core architecture) and produce a 45-second 16:9 launch video using ChalkMotion BYO-Brain (`07_apple_keynote_studio`). Start on the painful "before" workflow, sweep smoothly into our product's live flow with real UI/architecture mechanics, validate every `scene_0X.raw.html` with `chalkmotion_validate_scenes`, and render the final 30fps MP4.

## 2. Ugly Textbook PDF -> Living Illustrated Explainer (`02_kurzgesagt_cosmos`)

> Read `./chapter-photosynthesis.pdf` locally. Pick the 4 hardest visual mechanisms students confuse, prepare Cartesia narration + word timestamps + illustrated worlds via `chalkmotion_prepare_assets` (`02_kurzgesagt_cosmos`), author bespoke SVG/GSAP motion scenes pinned to `word_cues`, run `chalkmotion_validate_scenes`, and render via `chalkmotion_render_scene_pack`.

## 3. Architecture / PR Walkthrough (`05_prussian_blueprint`)

> Inspect `git diff main...HEAD` and explain our new request-sharding architecture in a crisp 60-second 16:9 engineering blueprint video (`05_prussian_blueprint`). Animate packets flowing through the router, queue, and parallel workers stroke-by-stroke synced to the narration.

---

## Reference Scene File

[`scene_01.raw.html`](./scene_01.raw.html) demonstrates the exact deterministic contract (`<!doctype html>`, local `./gsap.min.js`, `#camera_rig`, local illustrated assets, paused timeline, `window.__CM_SEEK(t)`, and clean bottom caption safe zone).

Lint it offline with zero API key:

```bash
npx -y chalkmotion-mcp validate ./examples/scene_01.raw.html
```
