import { test } from "node:test";
import assert from "node:assert/strict";
import { transform } from "sucrase";
import { local, demos } from "../forge/templates.ts";
import { generate } from "../forge/glm.ts";
import { POST, GET } from "../app/api/generate/route.ts";

for (const d of demos)
  test(d.label + "生成、修改、编译", () => {
    const build = local(d.prompt);
    assert.equal(build.kind, d.id);
    const next = local("标题改为「新项目」，换成蓝色主题", build.code, d.id);
    assert.equal(next.name, "新项目");
    assert.match(next.code, /useStoredState/);
    assert.match(
      transform(next.code, {
        transforms: ["jsx", "typescript", "imports"],
        production: true,
      }).code,
      /exports\.default/,
    );
  });
test("不支持的本地需求不冒充 AI 生成", () => {
  assert.throws(() => local("生成一个三维导航系统"), /请连接 GLM/);
});
const request = (
  origin = "https://studio.example",
  body = { prompt: "写个小工具", code: "" },
) =>
  new Request("https://studio.example/api/generate", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
test("跨域、无密钥及非法请求均不调用上游", async () => {
  delete process.env.GLM_API_KEY;
  delete process.env.ZHIPU_API_KEY;
  assert.equal((await GET().json()).configured, false);
  assert.equal((await POST(request("https://other.example"))).status, 403);
  assert.equal((await POST(request(undefined, {}))).status, 400);
  assert.equal((await POST(request())).status, 401);
});
test("模拟智谱分片响应，检查模型、代码提取和密钥边界", async (t) => {
  const code = "export default function App(){return <h1>你好</h1>}";
  let response = "";
  process.env.GLM_API_KEY = "test-only-placeholder";
  t.after(() => {
    delete process.env.GLM_API_KEY;
  });
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url === "/api/generate")
      return POST(new Request("https://studio.example/api/generate", options));
    assert.equal(url, "https://open.bigmodel.cn/api/paas/v4/chat/completions");
    assert.equal(JSON.parse(options.body).model, "glm-4.7-flash");
    assert.equal(options.headers.Authorization, "Bearer test-only-placeholder");
    assert.equal(options.body.includes("test-only-placeholder"), false);
    const line = (content) =>
      "data: " +
      JSON.stringify({ choices: [{ delta: { content } }] }) +
      "\r\n\r\n";
    const data = new TextEncoder().encode(
      line("好。\n```jsx\n" + code.slice(0, 25)) +
        line(code.slice(25) + "\n```") +
        "data: [DONE]\n",
    );
    return new Response(
      new ReadableStream({
        start(c) {
          for (let i = 0; i < data.length; i += 7)
            c.enqueue(data.slice(i, i + 7));
          c.close();
        },
      }),
    );
  });
  response = await generate(
    "生成测试",
    "",
    "",
    "",
    new AbortController().signal,
    () => {},
  );
  assert.equal(response, code);
  assert.equal((await GET().text()).includes("placeholder"), false);
});
