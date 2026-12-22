# Contributing to `chalkmotion-mcp`

Thank you for contributing! `chalkmotion-mcp` is designed to stay **tiny, readable, and zero-dependency** so developers and coding agents can audit and run it instantaneously via `npx -y chalkmotion-mcp`.

## Guidelines

- **Zero runtime dependencies:** Do not add packages to `dependencies` in `package.json`. Use Node.js >= 22 built-ins (`fetch`, `node:fs`, `node:path`, `node:readline`, `node:test`).
- **Keep tool schemas synced with `chalkmotion.app/mcp`:** Every authenticated tool should map cleanly to ChalkMotion's public REST API.
- **Test before opening a PR:**
  ```bash
  npm test
  npm run validate:example
  ```
- **Client configs & examples welcome:** PRs adding setup docs for additional MCP clients (Windsurf, Cline, Roo Code, Zed, etc.) or high-craft example prompts/scenes under `examples/` are always appreciated.

## Version Sync

When bumping versions, keep `version` identical across:
1. `package.json`
2. `server.json` (both top-level `version` and `packages[0].version`)
3. `SERVER_INFO.version` in `server.mjs`

GitHub Actions CI verifies this automatically.
