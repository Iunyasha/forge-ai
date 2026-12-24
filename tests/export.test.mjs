import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { strFromU8, unzipSync } from "fflate";
import { transform } from "sucrase";
import { projectArchive } from "../forge/export-project.ts";
import { local } from "../forge/templates.ts";

const project = code => ({
  id: "app-123",
  name: "../../测试</title><script>payload</script>",
  current: 1,
  versions: [
    { code: "previous-version" },
    { code, request: "private-prompt", summary: "private-summary" },
    { code: "later-version" },
  ],
  apiKey: "private-config",
});

test("React 工程只包含选中版本和应用数据，路径、HTML 和 npm 脚本不使用项目输入", async t => {
  t.mock.method(globalThis, "fetch", () => assert.fail("不含照片的应用应能离线导出"));
  const code = local("任务清单").code;
  const data = { items: [{ name: "</script> 🍃", done: false }], limit: 0 };
  const files = unzipSync(await projectArchive(project(code), data));
  const read = file => strFromU8(files[file]);
  const pkg = JSON.parse(read("package.json"));
  assert.deepEqual(Object.keys(pkg.scripts).sort(), ["build", "dev", "preview"]);
  assert.equal(pkg.scripts.dev, "vite");
  assert.match(pkg.scripts.build, /^vite build/);
  assert.ok(pkg.dependencies.react && pkg.dependencies["react-dom"] && pkg.devDependencies.vite);
  assert.equal(read("src/App.tsx"), code);
  assert.deepEqual(JSON.parse(read("src/data.json")), data);
  assert.deepEqual(JSON.parse(read("src/project.json")), { name: project(code).name, storageKey: "forge-app-123" });
  assert.match(read("README.md"), /npm install[\s\S]+npm run dev[\s\S]+npm run build/);
  assert.match(read("index.html"), /default-src 'none'/);
  assert.doesNotMatch(read("index.html"), /payload|https?:\/\//);
  for (const name of Object.keys(files)) {
    assert.doesNotMatch(name, /(^\/|\.\.|\\|\.env|node_modules|workbench|\.next)/);
    assert.doesNotMatch(read(name), /previous-version|later-version|private-|GLM_API_KEY|\/api\/generate/);
    if (/\.[jt]sx?$/.test(name))
      transform(read(name), { transforms: ["typescript", "jsx"] });
  }
});

test("导出沿用预览图标、持久化 Hook 和按需 Tailwind 样式", async () => {
  const files = unzipSync(await projectArchive(project(local("记账本").code), {}));
  const runtime = strFromU8(files["src/runtime.js"]);
  const preview = await readFile(new URL("../forge/runtime.jsx", import.meta.url), "utf8");
  const icons = src => src.match(/const Icons = \{([^}]+)\}/)[1].match(/\w+/g).sort();
  assert.deepEqual(icons(runtime), icons(preview));
  assert.match(runtime, /function useStoredState/);
  assert.match(runtime, /localStorage\.setItem/);
  assert.match(strFromU8(files["src/base.css"]), /@layer forge-reset/);
  const utilities = strFromU8(files["src/utilities.js"]);
  assert.equal(utilities.match(/const utility = .+/)[0], preview.match(/const utility = .+/)[0]);
  assert.match(utilities, /MutationObserver/);
  assert.match(utilities, /tailwindcss\/index.css\?raw/);
});

test("相册只读取内置照片并完整封装，资源失败时拒绝下载残缺工程", async t => {
  const p = project(local("摄影集").code);
  const images = new Map(["alpine.jpg", "lake.jpg", "peak.jpg"].map((name, i) =>
    ["/" + name, Uint8Array.of(255, 216, 255, i)]));
  t.mock.method(globalThis, "fetch", async path => {
    assert.ok(images.has(path));
    return new Response(images.get(path));
  });
  const files = unzipSync(await projectArchive(p, {}));
  for (const [path, bytes] of images) {
    assert.deepEqual(files["src/assets" + path], bytes);
    assert.ok(strFromU8(files["src/runtime.js"]).includes("./assets" + path));
  }
  globalThis.fetch.mock.mockImplementation(async () => new Response(null, { status: 404 }));
  await assert.rejects(projectArchive(p, {}), /图片资源/);
});
