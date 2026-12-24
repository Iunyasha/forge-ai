import test from "node:test";
import assert from "node:assert/strict";
import { GET, POST } from "../app/api/generate/route.ts";

const router = "https://api.router.ai/v1/chat/completions";
const zhipu = "https://open.bigmodel.cn/api/paas/v4/chat/completions";
const model = "deepseek-v4-flash";
const chunk = 'data: {"choices":[{"delta":{"content":"应用","reasoning_content":"private"}}]}\r\n\r\n';
const done = "data: [DONE]\n\n";
const day = 86400000;

// Each test uses a fresh UTC date and fake credentials in this test process.
let date = 20000;
function setup(t) {
  process.env.GLM_API_KEY = "fake-server-glm";
  process.env.ZHIPU_API_KEY = "";
  process.env.DEEPSEEK_API_KEY = "fake-server-deepseek";
  const mock = { now: ++date * day + day / 2, calls: [], reply: () => new Response(chunk + done) };
  t.mock.method(Date, "now", () => mock.now);
  t.mock.method(globalThis, "fetch", async (url, { body, headers, redirect }) => {
    mock.calls.push({ url, headers, redirect, payload: JSON.parse(body) });
    return mock.reply();
  });
  return mock;
}

function send(overrides = {}, key = "fake-own-glm", ip = "local") {
  return POST(new Request("https://test.example/api/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forge-key": key, "x-real-ip": ip },
    body: JSON.stringify({ provider: "deepseek", prompt: "🌟", code: "", ...overrides }),
  }));
}

test("仅报告服务可用性，未知服务、缺少 DeepSeek 服务端密钥或输入超限都不发请求", async t => {
  const mock = setup(t);
  process.env.GLM_API_KEY = "";
  const flags = await GET().json();
  assert.equal(flags.configured, false);
  assert.equal(flags.deepseek, true);
  assert.doesNotMatch(JSON.stringify(flags), /fake-/);
  assert.equal((await send({ provider: "glm" }, "")).status, 401);
  for (const provider of [null, "unknown", "deepseek-v4-flash"])
    assert.equal((await send({ provider })).status, 400);
  assert.equal((await send({ code: "x".repeat(31999) })).status, 400);
  process.env.DEEPSEEK_API_KEY = " ";
  assert.equal((await GET().json()).deepseek, false);
  assert.equal((await send()).status, 503);
  assert.equal(mock.calls.length, 0);
});

test("DeepSeek 固定目标和参数，支持分段 UTF-8，GLM 缺省和显式配置均与其隔离", async t => {
  const mock = setup(t);
  const data = new TextEncoder().encode(": keepalive\n\n" + chunk + done);
  mock.reply = () => new Response(new ReadableStream({
    start(controller) {
      for (const byte of data) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    },
  }));
  const code = "x".repeat(31998);
  const response = await send({ code, error: "repair", model: "override", endpoint: "ignored" });
  assert.equal(response.headers.get("X-Forge-Model"), model);
  const text = await response.text();
  assert.match(text, /应用/);
  assert.match(text, /\[DONE\]/);
  assert.doesNotMatch(text, /private|reasoning_content|fake-/);
  const { url, headers, redirect, payload } = mock.calls[0];
  assert.equal(url, router);
  assert.equal(redirect, "error");
  assert.equal(headers.Authorization, "Bearer fake-server-deepseek");
  assert.doesNotMatch(JSON.stringify(mock.calls), /fake-own|server-glm|x-forge-key/);
  assert.equal(payload.model, model);
  assert.equal(payload.stream, true);
  assert.equal(payload.max_tokens, 6000);
  assert.deepEqual(payload.thinking, { type: "disabled" });
  assert.deepEqual(JSON.parse(payload.messages[1].content), {
    request: "🌟", currentSource: code, repairError: "repair",
  });
  await send({ provider: undefined }, "");
  await send({ provider: "glm" });
  assert.deepEqual(mock.calls.slice(1).map(c => [c.url, c.headers.Authorization]), [
    [zhipu, "Bearer fake-server-glm"], [zhipu, "Bearer fake-own-glm"],
  ]);
});

test("上游错误、重定向和超时不重试，错误内容只提示手动切换到 GLM", async t => {
  const mock = setup(t);
  for (const status of [307, 401, 429, 500, 0]) {
    mock.reply = () => {
      if (!status) throw Error("private");
      return Response.json({ error: { code: 1302, message: "private" } }, { status });
    };
    const response = await send();
    assert.equal(response.status, status === 429 ? 429 : 502);
    const { error } = await response.json();
    assert.match(error, /GLM/);
    assert.doesNotMatch(error, /fake-|private/);
  }
  assert.deepEqual(mock.calls.map(c => c.url), Array(5).fill(router));
});

test("截断、空结果、SSE 报错和流读取失败都不能当作成功", async t => {
  const mock = setup(t);
  const responses = [
    chunk, done, chunk + 'data: {"error":{"message":"private"}}\n\n' + done,
    chunk + "data: private\n" + done, chunk + "event: error\n" + done,
    chunk + 'data: {"choices":[{"finish_reason":"length"}]}\n' + done,
    chunk + 'data: {"choices":[{"error":"private"}]}\n' + done,
    new ReadableStream({ pull(controller) { controller.error(Error("private")); } }),
  ];
  for (const body of responses) {
    mock.reply = () => new Response(body);
    const text = await (await send()).text();
    assert.match(text, /"error":".*GLM/);
    assert.doesNotMatch(text, /private|fake-|\[DONE\]/);
  }
  assert.deepEqual(mock.calls.map(c => c.url), Array(responses.length).fill(router));
});

test("取消响应会停止上游流，不发起新请求", async t => {
  const mock = setup(t);
  let stopped = false;
  mock.reply = () => new Response(new ReadableStream({
    start(controller) { controller.enqueue(new TextEncoder().encode(chunk)); },
    cancel() { stopped = true; },
  }));
  const reader = (await send()).body.getReader();
  assert.match(new TextDecoder().decode((await reader.read()).value), /应用/);
  await reader.cancel();
  assert.equal(stopped, true);
  assert.equal(mock.calls.length, 1);
});

test("跨访客并发、失败和修复共用滚动窗口与 UTC 日额度，GLM 独立", async t => {
  const mock = setup(t);
  mock.reply = () => new Response("private", { status: 500 });
  for (const n of [8, 8, 4]) {
    const results = await Promise.all(Array.from({ length: n + 1 }, (_, i) =>
      send({ error: "repair" }, "", "visitor-" + i)));
    assert.equal(results.filter(r => r.status === 502).length, n);
    assert.equal(results.filter(r => r.status === 429).length, 1);
    mock.now += 599999;
    assert.equal((await send()).status, 429);
    mock.now++;
  }
  assert.equal((await send()).status, 429);
  assert.equal(mock.calls.length, 20);
  mock.reply = () => new Response(chunk + done);
  assert.equal((await send({ provider: "glm" })).status, 200);
  mock.now = (date + 1) * day - 1;
  assert.equal((await send()).status, 429);
  mock.now++;
  assert.equal((await send()).status, 200);
});

test("UTC 午夜重置日限额时，保留最近 10 分钟的请求", async t => {
  const mock = setup(t);
  mock.now = (date + 1) * day - 1;
  for (let i = 0; i < 8; i++) assert.equal((await send()).status, 200);
  mock.now++;
  assert.equal((await send()).status, 429);
  mock.now += 599999;
  assert.equal((await send()).status, 200);
});
