import test from "node:test";
import assert from "node:assert/strict";
import { POST } from "../app/api/generate/route.ts";
import { checkStorage, generate } from "../forge/glm.ts";

const url = "https://test.example/api/generate";
const prompt = "新增可搜索的清单";
const previous = "export default function App(){ return <h1>原应用</h1> }";
const backup = "glm-4-flash-250414";
const primary = "glm-4.7-flash";
const stream = () => new Response('data: {"choices":[{"delta":{"content":"export default function App(){}"}}]}\n\ndata: [DONE]\n\n');
const denied = code => Response.json({ error: { code, message: "internal-only" } }, { status: 429 });

for (const code of [1302, "1305"]) {
  test("主模型 " + code + " 时原需求、源码和修复参数转给备用模型一次，并记录实际来源", async t => {
    const calls = [];
    t.mock.method(globalThis, "fetch", async (endpoint, options) => {
      if (endpoint === "/api/generate") return POST(new Request(url, options));
      assert.equal(endpoint, "https://open.bigmodel.cn/api/paas/v4/chat/completions");
      assert.equal(options.headers.Authorization, "Bearer fake-test-key");
      calls.push(JSON.parse(options.body));
      return calls.length === 1 ? denied(code) : stream();
    });
    const models = [];
    const result = await generate(prompt, previous, "补充输入框", "fake-test-key",
      new AbortController().signal, () => {}, model => models.push(model));
    assert.match(result, /export default/);
    assert.deepEqual(models, ["GLM-4-Flash-250414"]);
    assert.deepEqual(calls.map(c => c.model), [primary, backup]);
    assert.deepEqual(calls[0].messages, calls[1].messages);
    const sent = JSON.parse(calls[1].messages[1].content);
    assert.equal(sent.request.split("\n")[0], prompt);
    assert.match(sent.request, /type='search'/);
    assert.equal(sent.currentSource, previous);
    assert.equal(sent.repairError, "补充输入框");
    assert.equal("thinking" in calls[1], false);
  });
}

function req(signal) {
  return new Request(url, { method: "POST", signal, headers: {
    "Content-Type": "application/json", "x-forge-key": "only-for-tests"
  }, body: JSON.stringify({ prompt, code: "" }) });
}

test("主模型正常、欠费、用量上限、未知限制、鉴权和中断均不重发", async t => {
  let calls = 0, next;
  t.mock.method(globalThis, "fetch", async () => { calls++; return next; });
  for (const [response, expected, message] of [
    [stream(), 200, /DONE/], [denied(1113), 429, /欠费/],
    [denied(1308), 429, /重置/], [denied(1310), 429, /重置/],
    [denied(1313), 429, /账户限制/], [new Response("", {status: 401}), 401, /鉴权/],
    [new Response("data: partial\n\ndata: {\"error\":true}\n"), 200, /partial/],
  ]) {
    calls = 0;
    next = response;
    const out = await POST(req());
    assert.equal(out.status, expected);
    if (expected === 200) assert.equal(out.headers.get("X-Forge-Model"), primary);
    const text = await out.text();
    assert.match(text, message);
    assert.doesNotMatch(text, /internal-only/);
    assert.equal(calls, 1);
  }
});

test("两模型都繁忙时只切换一次，取消后不发下一次请求", async t => {
  const ctrl = new AbortController();
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    if (++calls === 3) ctrl.abort();
    return denied(1302);
  });
  const out = await POST(req());
  assert.equal(out.status, 429);
  assert.match((await out.json()).error, /两个免费模型/);
  assert.equal(calls, 2);
  await POST(req(ctrl.signal));
  assert.equal(calls, 3);
});

test("明确要求刷新保留时拦截只使用临时状态的结果，保留有意重置和普通临时 UI", () => {
  const prompt = "饮水记录器，刷新保留进度";
  const missing = "const [water, setWater] = useState(0); // useStoredState('water',0)";
  assert.throws(() => checkStorage(prompt, missing), /useStoredState/);
  checkStorage(prompt, 'const [water, setWater] = useStoredState("water", 0)');
  checkStorage("喝水提醒，每次刷新后清空", missing);
  checkStorage("网页，刷新按钮更新列表", missing);
});
