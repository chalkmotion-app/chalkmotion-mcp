import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const serverPath = path.resolve(repoRoot, "server.mjs");
const exampleScenePath = path.resolve(repoRoot, "examples/scene_01.raw.html");

function createMcpClient(extraEnv = {}) {
  const proc = spawn("node", [serverPath], {
    stdio: ["pipe", "pipe", "pipe"],
    env: { ...process.env, ...extraEnv },
  });
  let buf = "";
  const pending = new Map();
  let nextId = 1;

  proc.stdout.on("data", (chunk) => {
    buf += chunk.toString("utf8");
    const lines = buf.split("\n");
    buf = lines.pop() || "";
    for (const line of lines) {
      if (!line.trim()) continue;
      const msg = JSON.parse(line);
      if (msg.id && pending.has(msg.id)) {
        const resolve = pending.get(msg.id);
        pending.delete(msg.id);
        resolve(msg);
      }
    }
  });

  return {
    send(method, params = {}) {
      const id = nextId++;
      return new Promise((resolve) => {
        pending.set(id, resolve);
        proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
      });
    },
    close() {
      proc.kill();
    },
  };
}

test("chalkmotion-mcp v1.2 works in remote cloud mode with cm_live_ API key, file_path upload & work_dir scene pack", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cm-mcp-test-"));
  const sampleImg = path.join(tmpDir, "logo.png");
  fs.writeFileSync(sampleImg, Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]));
  const sampleHtml = fs.readFileSync(exampleScenePath, "utf8");
  fs.writeFileSync(path.join(tmpDir, "scene_01.raw.html"), sampleHtml, "utf8");

  const fakeApiKey = "cm_live_" + "a".repeat(48);
  const seen = { uploads: [], renderBody: null, authHeaders: [] };

  const mockServer = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    seen.authHeaders.push({
      path: url.pathname,
      auth: req.headers.authorization || "",
      xKey: req.headers["x-api-key"] || "",
    });

    const chunks = [];
    for await (const c of req) chunks.push(c);
    const rawBuf = Buffer.concat(chunks);
    const sendJson = (code, obj) => {
      res.writeHead(code, { "Content-Type": "application/json" });
      res.end(JSON.stringify(obj));
    };

    if (req.method === "GET" && url.pathname === "/api/health") {
      return sendJson(200, { ok: true, brand: "chalkmotion.app", byob_ready: true });
    }
    if (req.method === "GET" && url.pathname === "/api/video/styles") {
      return sendJson(200, { styles: [{ id: "02_kurzgesagt_cosmos" }, { id: "05_prussian_blueprint" }] });
    }
    if (req.method === "POST" && url.pathname === "/api/byob/prepare") {
      const body = JSON.parse(rawBuf.toString("utf8"));
      return sendJson(202, { ok: true, job_id: "byob_mock_01", stage: body.await_uploads ? "awaiting_uploads" : "preparing_assets" });
    }
    if (req.method === "PUT" && url.pathname === "/api/byob/upload") {
      seen.uploads.push({
        job_id: url.searchParams.get("job_id"),
        name: url.searchParams.get("name"),
        bytes: rawBuf.length,
        ct: req.headers["content-type"],
      });
      return sendJson(200, { ok: true, job_id: url.searchParams.get("job_id"), name: url.searchParams.get("name"), bytes: rawBuf.length });
    }
    if (req.method === "POST" && url.pathname === "/api/byob/start") {
      return sendJson(202, { ok: true, job_id: "byob_mock_01", stage: "preparing_assets" });
    }
    if (req.method === "GET" && url.pathname === "/api/byob/jobs/byob_mock_01") {
      return sendJson(200, { ok: true, job: { job_id: "byob_mock_01", stage: "assets_ready" } });
    }
    if (req.method === "POST" && url.pathname === "/api/byob/render") {
      seen.renderBody = JSON.parse(rawBuf.toString("utf8"));
      return sendJson(202, { ok: true, job_id: seen.renderBody.job_id, stage: "rendering_byob", scenes_uploaded: Object.keys(seen.renderBody.scenes).length });
    }
    if (req.method === "GET" && url.pathname === "/api/video/jobs") {
      return sendJson(402, { ok: false, error: "Insufficient credits" });
    }
    return sendJson(404, { ok: false, error: "Not found" });
  });

  await new Promise((resolve) => mockServer.listen(0, "127.0.0.1", resolve));
  const { port } = mockServer.address();

  const client = createMcpClient({
    CHALKMOTION_API_BASE: `http://127.0.0.1:${port}`,
    CHALKMOTION_API_KEY: fakeApiKey,
  });

  try {
    const init = await client.send("initialize", { protocolVersion: "2025-03-26", capabilities: {} });
    assert.equal(init.result.serverInfo.name, "chalkmotion-mcp");
    assert.equal(init.result.serverInfo.version, "1.2.0");

    const tools = await client.send("tools/list");
    const toolNames = tools.result.tools.map((t) => t.name);
    for (const reqTool of [
      "chalkmotion_health",
      "chalkmotion_list_styles",
      "chalkmotion_validate_scenes",
      "chalkmotion_draft_course_ad_prompt",
      "chalkmotion_prepare_assets",
      "chalkmotion_upload_asset",
      "chalkmotion_start_prepare",
      "chalkmotion_get_byob_job",
      "chalkmotion_render_scene_pack",
    ]) {
      assert.ok(toolNames.includes(reqTool), `Missing tool ${reqTool}`);
    }

    const resList = await client.send("resources/list");
    assert.equal(resList.result.resources.length, 2);

    // Public zero-credit draft works across global languages
    const arDraft = await client.send("tools/call", {
      name: "chalkmotion_draft_course_ad_prompt",
      arguments: { topic: "GCC Safety Training", region: "AE", language: "ar", angle: "technical_blueprint" },
    });
    const arJson = JSON.parse(arDraft.result.content[0].text);
    assert.equal(arJson.api_payload.language, "ar");
    assert.equal(arJson.api_payload.voice_id, "raed_ar");
    assert.equal(arJson.api_payload.aspect_ratio, "16:9");

    // Public zero-credit offline scene validator passes on example scene
    const valGood = await client.send("tools/call", {
      name: "chalkmotion_validate_scenes",
      arguments: { work_dir: tmpDir },
    });
    assert.ok(!valGood.result.isError, valGood.result.content[0].text);
    const valGoodJson = JSON.parse(valGood.result.content[0].text);
    assert.equal(valGoodJson.ok, true);
    assert.equal(valGoodJson.error_count, 0);
    assert.equal(valGoodJson.warning_count, 0);

    // Public offline scene validator flags missing __CM_SEEK & external CDN
    const valBad = await client.send("tools/call", {
      name: "chalkmotion_validate_scenes",
      arguments: {
        scenes: { "1": "<html><body><script src='https://cdn.example.com/gsap.js'></script></body></html>" },
      },
    });
    const valBadJson = JSON.parse(valBad.result.content[0].text);
    assert.equal(valBadJson.ok, false);
    assert.ok(valBadJson.error_count >= 3);

    // Unsafe upload filename is rejected client-side before network call
    const badUp = await client.send("tools/call", {
      name: "chalkmotion_upload_asset",
      arguments: { job_id: "byob_mock_01", name: "../evil.png", file_path: sampleImg },
    });
    assert.equal(badUp.result.isError, true);
    assert.match(badUp.result.content[0].text, /byob_/);

    // Remote prepare (await_uploads) -> upload via local file_path -> start_prepare -> poll -> render via work_dir
    const prep = await client.send("tools/call", {
      name: "chalkmotion_prepare_assets",
      arguments: {
        topic: "Photosynthesis Live",
        await_uploads: true,
        scenes: [{ index: 1, narration: "Sunlight excites electrons inside chlorophyll." }],
      },
    });
    assert.ok(!prep.result.isError, prep.result.content[0].text);
    const prepJson = JSON.parse(prep.result.content[0].text);
    assert.equal(prepJson.job_id, "byob_mock_01");
    assert.equal(prepJson.stage, "awaiting_uploads");

    const up = await client.send("tools/call", {
      name: "chalkmotion_upload_asset",
      arguments: { job_id: "byob_mock_01", name: "byob_logo.png", file_path: sampleImg },
    });
    assert.ok(!up.result.isError, up.result.content[0].text);
    assert.equal(seen.uploads.length, 1);
    assert.equal(seen.uploads[0].name, "byob_logo.png");
    assert.equal(seen.uploads[0].bytes, 12);
    assert.equal(seen.uploads[0].ct, "image/png");

    const start = await client.send("tools/call", {
      name: "chalkmotion_start_prepare",
      arguments: { job_id: "byob_mock_01", asset_uploads: { "logo.png": "byob_logo.png" }, skip_art: true },
    });
    assert.ok(!start.result.isError, start.result.content[0].text);

    const poll = await client.send("tools/call", {
      name: "chalkmotion_get_byob_job",
      arguments: { job_id: "byob_mock_01" },
    });
    assert.ok(!poll.result.isError, poll.result.content[0].text);
    assert.equal(JSON.parse(poll.result.content[0].text).job.stage, "assets_ready");

    const render = await client.send("tools/call", {
      name: "chalkmotion_render_scene_pack",
      arguments: { job_id: "byob_mock_01", work_dir: tmpDir },
    });
    assert.ok(!render.result.isError, render.result.content[0].text);
    assert.equal(seen.renderBody.job_id, "byob_mock_01");
    assert.equal(seen.renderBody.scenes["1"], sampleHtml);

    // Verify cm_live_ API key was forwarded cleanly via Authorization: Bearer only (no redundant X-API-Key)
    const authedCall = seen.authHeaders.find((h) => h.path === "/api/byob/render");
    assert.equal(authedCall.auth, `Bearer ${fakeApiKey}`);
    assert.equal(authedCall.xKey, "");

    // Verify non-media spoofed file (e.g. text/secret renamed .png) is blocked by magic-byte gate
    const fakeSecretPng = path.join(tmpDir, "fake_secret.png");
    fs.writeFileSync(fakeSecretPng, "PRIVATE KEY DATA NOT A PNG", "utf8");
    const spoofUp = await client.send("tools/call", {
      name: "chalkmotion_upload_asset",
      arguments: { job_id: "byob_mock_01", name: "byob_fake.png", file_path: fakeSecretPng },
    });
    assert.equal(spoofUp.result.isError, true);
    assert.match(spoofUp.result.content[0].text, /media signature/i);

    // Verify path traversal in job_id is rejected before request construction
    const badJob = await client.send("tools/call", {
      name: "chalkmotion_get_byob_job",
      arguments: { job_id: "../../admin" },
    });
    assert.equal(badJob.result.isError, true);
    assert.match(badJob.result.content[0].text, /Invalid job_id/);

    // Verify 402 responses include actionable pricing URL hint
    const creditsErr = await client.send("tools/call", { name: "chalkmotion_list_jobs", arguments: {} });
    assert.equal(creditsErr.result.isError, true);
    assert.match(creditsErr.result.content[0].text, /chalkmotion\.app\/#pricing/);
  } finally {
    client.close();
    mockServer.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("CLI --version, --help, and offline validate subcommand work with zero credentials", () => {
  const versionOut = execFileSync("node", [serverPath, "--version"], { encoding: "utf8" });
  assert.match(versionOut, /^chalkmotion-mcp v1\.2\.0\n$/);

  const helpOut = execFileSync("node", [serverPath, "--help"], { encoding: "utf8" });
  assert.match(helpOut, /validate <dir-or-html>/);

  const jsonOut = execFileSync("node", [serverPath, "validate", exampleScenePath, "--json"], { encoding: "utf8" });
  const parsed = JSON.parse(jsonOut);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.error_count, 0);
  assert.equal(parsed.warning_count, 0);
  assert.ok(parsed.scenes[0].stats.tweens >= 8);
});

test("public package contains no internal admin endpoints or local runner hooks", () => {
  const src = fs.readFileSync(serverPath, "utf8");
  for (const forbidden of [
    "CHALKMOTION_ADMIN_SECRET",
    "CHALKMOTION_EMAIL",
    "/api/admin/access-link",
    "CHALKMOTION_LOCAL_ENGINE_DIR",
    "byob_runner.py",
  ]) {
    assert.ok(!src.includes(forbidden), `Public server.mjs must not reference internal symbol: ${forbidden}`);
  }

  const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8"));
  const srv = JSON.parse(fs.readFileSync(path.join(repoRoot, "server.json"), "utf8"));
  assert.equal(pkg.version, srv.version);
  assert.equal(pkg.version, srv.packages[0].version);
  assert.equal(pkg.mcpName, srv.name);

  // Verify plaintext remote HTTP CHALKMOTION_API_BASE is rejected on startup
  assert.throws(
    () => execFileSync("node", [serverPath, "--version"], {
      env: { ...process.env, CHALKMOTION_API_BASE: "http://evil.example.com" },
      stdio: "pipe",
    }),
    /must use https:\/\//,
  );
});
