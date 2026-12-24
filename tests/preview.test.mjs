import test from "node:test";
import assert from "node:assert/strict";
import { checkInteractions, extractComponent } from "../forge/glm.ts";
import { probeAddAction } from "../forge/probe.js";
import { makeHTML } from "../forge/sandbox.ts";
import { readFile } from "node:fs/promises";
import { transform } from "sucrase";

test("禁用的弹窗会触发修复，普通文字、注释和组件属性不受影响", () => {
  for (const line of [
    "const title = prompt('请输入任务名称')",
    "const onClick=()=>window.confirm('确定？')",
    "function save(){ globalThis.alert('完成') }",
  ]) assert.throws(() => checkInteractions(line), /页内/);
  checkInteractions('const hint="prompt()"; /* confirm() */ state.prompt(value); // alert()');
  checkInteractions('const onSubmit=e=>{e.preventDefault(); setItems([...items,title])}');
});

test("分开的 JSX 与 CSS 都得到保留，特殊字符不会脱离样式字符串", () => {
  const component = 'export default function App(){return <div className="panel"/>}';
  const css = '.panel {display:flex;content:"${value}";}';
  const code = extractComponent(["```jsx",component,"```","","```css",css,"```"].join("\r\n"));
  assert.ok(code.includes(component));
  assert.ok(code.includes(JSON.stringify(css)));
  assert.doesNotThrow(() => transform(code,{transforms:["jsx","typescript","imports"]}));
  assert.equal(extractComponent(component),component);
});

test("预览和下载使用相同的离线运行时，CSS 优先级独立，沙箱不依赖 CDN", async t => {
  const runtime = await readFile(new URL("../public/runtime.js",import.meta.url),"utf8");
  t.mock.method(globalThis, "fetch", async url => {
    assert.equal(url, "/runtime.js");
    return new Response(runtime);
  });
  const code = 'export default function App(){return <button className="flex px-4 bg-blue-500">添加</button>}';
  for (const mode of ["standalone","inspect","preview"]) {
    const html = await makeHTML(code,"check",{},"uid",mode);
    assert.match(html, /@layer forge-reset/);
    assert.match(html, /--color-blue-500/);
    assert.match(html, /default-src 'none'/);
    assert.doesNotMatch(html, /<script src=|<link rel="stylesheet"/);
    assert.ok(html.includes('"standalone":' + (mode === "standalone")));
    assert.ok(html.includes('"inspecting":' + (mode === "inspect")));
  }
});

test("试点只有加号的空表单，拒绝无响应的提交，允许弹出输入框或使用现有输入框", async () => {
  let clicks = 0;
  const body = { innerHTML: "<form><button>+</button></form>" };
  const button = {
    type: "submit", form: { querySelector: () => null },
    getClientRects: () => [{}], getAttribute: () => null, textContent: "",
    querySelector: s => s === ".lucide-plus", click: () => { clicks++; },
  };
  const field = { type: "text", placeholder: "搜索任务...", getClientRects: () => [{}], getAttribute: () => null };
  const root = {
    ownerDocument: { body },
    querySelectorAll: s => s.startsWith("form") ? [button] : [field],
  };
  await assert.rejects(probeAddAction(root), /空表单/);
  button.click = () => { clicks++; body.innerHTML += "<input>"; };
  await probeAddAction(root);
  field.placeholder = "任务名称";
  await probeAddAction(root);
  assert.equal(clicks, 2);
});
