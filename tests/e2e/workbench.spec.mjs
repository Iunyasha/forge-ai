import { expect, test } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

// Deterministic model output. The real workbench compiles, inspects, runs and saves it.
const first = `export default function App() {
  const [items, setItems] = useStoredState("tasks", []);
  const [name, setName] = useState("");
  function add(e) {
    e.preventDefault();
    if (!name.trim()) return;
    setItems([...items, name.trim()]);
    setName("");
  }
  return <main>
    <h1>今日任务</h1>
    <form onSubmit={add}>
      <input aria-label="任务名称" value={name} onChange={e => setName(e.target.value)} />
      <button>添加</button>
    </form>
    <ul>{items.map((item, i) => <li key={i}>{item}</li>)}</ul>
  </main>;
}`;
const second = first.replace("今日任务", "本周任务");
const broken = `export default function App() {
  return <form onSubmit={e => e.preventDefault()}><button>+</button></form>;
}`;
const preview = page => page.frameLocator('iframe[title="应用预览"]');

test.beforeEach(async ({ context, baseURL }) => {
  await context.route(/^https?:/, route => {
    const url = new URL(route.request().url());
    if (url.origin !== baseURL) return route.abort();
    return route.continue();
  });
});

async function openWorkbench(page, responses, config) {
  const calls = [];
  await page.route("**/api/generate", route => {
    const request = route.request();
    if (request.method() === "GET")
      return config ? route.fulfill({ json: config }) : route.fallback();
    const content = responses[calls.length];
    const body = request.postDataJSON();
    calls.push({ ...body, hasForgeKey: Object.hasOwn(request.headers(), "x-forge-key") });
    if (!content) return route.fulfill({ status: 500, json: { error: "多余的生成请求" } });
    if (typeof content !== "string") return route.fulfill(content);
    const event = JSON.stringify({ choices: [{ delta: { content } }] });
    return route.fulfill({
      contentType: "text/event-stream",
      headers: { "X-Forge-Model": body.provider === "deepseek" ? "deepseek-v4-flash" : "glm-4.7-flash" },
      body: `data: ${event}\n\ndata: [DONE]\n\n`,
    });
  });
  await page.goto("/");
  await expect(page.getByTitle("选择生成方式")).toContainText(config?.deepseek ? "DeepSeek-V4-Flash" : "GLM-4.7-Flash");
  return calls;
}

async function submit(page, prompt, edit = false) {
  await page.getByRole("textbox", { name: edit ? "修改需求" : "应用需求" }).fill(prompt);
  await page.getByRole("button", { name: edit ? "发送修改" : "生成应用" }).click();
}

async function addTask(app, name) {
  await app.getByRole("textbox", { name: "任务名称" }).fill(name);
  await app.getByRole("button", { name: "添加" }).click();
  await expect(app.getByText(name, { exact: true })).toBeVisible();
}

async function download(page, name) {
  await page.getByTitle("导出应用").click();
  const downloaded = page.waitForEvent("download");
  await page.getByRole("button", { name }).click();
  return downloaded;
}

test("旧配置未声明 DeepSeek 时仍默认用 GLM 生成", async ({ page }) => {
  const calls = await openWorkbench(page, [first], { configured: true });
  await submit(page, "做一个任务清单");
  await expect(page.locator(".agent")).toContainText("GLM-4.7-Flash");
  expect(calls).toHaveLength(1);
  expect([undefined, "glm"]).toContain(calls[0].provider);
});

test("默认使用 DeepSeek，手动切换到 GLM 后刷新仍用 GLM 修改", async ({ page }) => {
  const calls = await openWorkbench(page, [first, second], { configured: true, deepseek: true });
  await submit(page, "做一个任务清单");
  await expect(page.locator(".agent")).toContainText("DeepSeek-V4-Flash");
  await expect(page.locator(".thread")).not.toContainText(/GLM|主模型繁忙|备用模型|降级/);
  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({ provider: "deepseek", hasForgeKey: false });

  const model = page.getByTitle("选择生成方式");
  await model.click();
  await page.getByRole("dialog").getByRole("button", { name: /^GLM-4\.7-Flash/ }).click();
  await expect(model).toContainText("GLM-4.7-Flash");
  await page.reload();
  await expect(model).toContainText("GLM-4.7-Flash");
  await submit(page, "标题改为本周任务", true);
  await expect(preview(page).getByRole("heading")).toHaveText("本周任务");
  expect(calls).toHaveLength(2);
  expect([undefined, "glm"]).toContain(calls[1].provider);
  expect(calls[1].code).toBe(first);
  await expect(page.locator(".agent")).toContainText(["DeepSeek-V4-Flash", "GLM-4.7-Flash"]);
});

test("DeepSeek 限流后不重试，切换到 GLM 保留需求并等待手动提交", async ({ page }) => {
  const limited = { status: 429, json: { error: "DeepSeek 请求限流，请稍后再试。" } };
  const calls = await openWorkbench(page, [limited, first], { configured: true, deepseek: true });
  const prompt = "做一个可以添加任务的清单";
  await submit(page, prompt);
  await expect(page.getByRole("alert")).toContainText("限流");
  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({ provider: "deepseek", hasForgeKey: false });

  await page.getByRole("button", { name: /切换到 GLM/ }).click();
  await expect(page.getByTitle("选择生成方式")).toContainText("GLM-4.7-Flash");
  await expect(page.getByRole("textbox", { name: "应用需求" })).toHaveValue(prompt);
  const generate = page.getByRole("button", { name: "生成应用" });
  await expect(generate).toBeEnabled();
  expect(calls).toHaveLength(1);
  await generate.click();
  await expect(page.locator(".agent")).toContainText("GLM-4.7-Flash");
  expect(calls).toHaveLength(2);
  expect([undefined, "glm"]).toContain(calls[1].provider);
  expect(calls[1].prompt).toContain(prompt);
});

test("仅配置 DeepSeek 时验证失败只修复一次，保留原版本和数据", async ({ page }) => {
  const invalid = 'export default function App() { throw Error("无法加载列表"); }';
  const calls = await openWorkbench(page, [first, invalid, invalid], { configured: false, deepseek: true });
  const app = preview(page);
  await submit(page, "做一个任务清单");
  await addTask(app, "保留的记录");
  await submit(page, "增加搜索功能", true);
  await expect(page.getByRole("alert")).toContainText(/1 次修复.*已保留原版本/);
  expect(calls).toHaveLength(3);
  for (const call of calls) expect(call).toMatchObject({ provider: "deepseek", hasForgeKey: false });
  expect(calls[1].code).toBe(first);
  expect(calls[2].code).toBe(invalid);
  expect(calls[2].error).toContain("无法加载列表");
  await expect(app.getByRole("listitem")).toHaveText(["保留的记录"]);
  await page.reload();
  await expect(page.locator(".version")).toHaveCount(1);
  await expect(app.getByRole("heading")).toHaveText("今日任务");
  await expect(app.getByRole("listitem")).toHaveText(["保留的记录"]);
});

test("新增任务、刷新、修改标题再回滚，两个版本共享最新记录", async ({ page }) => {
  const calls = await openWorkbench(page, [first, second]);
  const app = preview(page);
  await submit(page, "做一个可以添加任务的清单，刷新后保留数据");
  await addTask(app, "订车票");
  await page.reload();
  await expect(app.getByRole("listitem")).toHaveText(["订车票"]);

  await submit(page, "标题改为本周任务", true);
  await expect(app.getByRole("heading")).toHaveText("本周任务");
  await expect(app.getByRole("listitem")).toHaveText(["订车票"]);
  await addTask(app, "预订酒店");
  await page.getByTitle("历史版本").click();
  await page.getByRole("button", { name: /^V1/ }).click();
  await expect(app.getByRole("heading")).toHaveText("今日任务");
  await page.reload();
  await expect(app.getByRole("heading")).toHaveText("今日任务");
  await expect(app.getByRole("listitem")).toHaveText(["订车票", "预订酒店"]);
  await expect(page.getByRole("button", { name: /App.jsx · V2.*恢复/ })).toBeVisible();
  expect(calls).toHaveLength(2);
  expect(calls[1].code).toBe(first);
  expect(JSON.stringify(calls[1])).not.toContain("订车票");
});

test("试运行发现无响应加号后，携带出错代码修复，只保存可操作版本", async ({ page }) => {
  const calls = await openWorkbench(page, [broken, first]);
  await submit(page, "任务清单，支持添加");
  await addTask(preview(page), "提交申请");
  expect(calls).toHaveLength(2);
  expect(calls[1].code).toBe(broken);
  expect(calls[1].error).toContain("空表单");
  await expect(page.getByRole("button", { name: /App.jsx · V/ })).toHaveCount(1);
});

test("需求包含优先级时拦截遗漏的控件，验证选择结果随任务保存", async ({ page }) => {
  const prioritized = `export default function App() {
    const [items, setItems] = useStoredState("tasks", []);
    const [priority, setPriority] = useState("中");
    function add(e) {
      e.preventDefault();
      const task = e.target.elements.task.value;
      setItems([...items, { task, priority }]);
      e.target.elements.task.value = "";
    }
    return <main>
      <form onSubmit={add}>
        <input name="task" aria-label="任务名称" required />
        <select aria-label="优先级" value={priority} onChange={e => setPriority(e.target.value)}>
          <option>高</option><option>中</option><option>低</option>
        </select>
        <button>添加</button>
      </form>
      <ul>{items.map((t,i) => <li key={i}>{t.task} · {t.priority}</li>)}</ul>
    </main>;
  }`;
  const calls = await openWorkbench(page, [first, prioritized]);
  await submit(page, "任务清单，添加时可以选择优先级，刷新后保留");
  const app = preview(page);
  const priority = app.getByRole("combobox", { name: "优先级" });
  await expect(priority).toBeVisible();
  expect(calls).toHaveLength(2);
  expect(calls[1].error).toContain("优先级");
  await app.getByRole("textbox", { name: "任务名称" }).fill("更新资料");
  await priority.selectOption({ label: "高" });
  await app.getByRole("button", { name: "添加" }).click();
  await expect(app.getByRole("listitem")).toHaveText(["更新资料 · 高"]);
  await page.reload();
  await expect(app.getByRole("listitem")).toHaveText(["更新资料 · 高"]);
  await page.getByText(/验证记录 ·/).click();
  await expect(page.getByText("优先级选择")).toBeVisible();
  await expect(page.getByText("新增记录", { exact: true })).toBeVisible();
});

test("拦截未定义变量和无响应方向键，修复后可用真实键盘改变数值", async ({ page }) => {
  const counter = `export default function App() {
    const [count, setCount] = useState(0);
    useEffect(() => {
      function move(e) {
        if (e.key === "ArrowRight") setCount(n => n + 1);
        if (e.key === "ArrowLeft") setCount(n => n - 1);
      }
      window.addEventListener("keydown", move);
      return () => window.removeEventListener("keydown", move);
    }, []);
    return <button>计数 {count}</button>;
  }`;
  const typo = counter.replace("n + 1", "missingCount + 1");
  const inert = 'export default function App() { return <button>计数 0</button>; }';
  const calls = await openWorkbench(page, [typo, inert, counter]);
  await submit(page, "做一个左右方向键控制的计数器");
  const button = preview(page).getByRole("button");
  await expect(button).toHaveText("计数 0");
  expect(calls).toHaveLength(3);
  expect(calls[1].error).toContain("missingCount");
  expect(calls[2].error).toMatch(/方向键|按键/);
  await button.focus();
  await page.keyboard.press("ArrowRight");
  await expect(button).toHaveText("计数 1");
  await page.keyboard.press("ArrowLeft");
  await expect(button).toHaveText("计数 0");
});

test("浏览器默认计时策略下，一次生成即可验证八次方向键和重置", async ({ page }) => {
  const counter = `export default function App() {
    const [count, setCount] = useState(0);
    ForgeKit.useKeys(key => { if (key.startsWith("Arrow")) setCount(n => n + 1); });
    return <main><output>{count}</output><button onClick={() => setCount(0)}>重置</button></main>;
  }`;
  const calls = await openWorkbench(page, [counter], { configured: false, deepseek: true });
  await submit(page, "做一个按方向键计数的计数器，支持重置");
  const app = preview(page);
  // Eleven serial timers at one wake-up per second would exceed this budget.
  await expect(app.locator("output")).toHaveText("0", { timeout: 8000 });
  expect(calls).toHaveLength(1);
  await page.getByText(/验证记录 ·/).click();
  await expect(page.getByText("按键 × 8，画面有变化")).toBeVisible();
  await expect(page.getByText("重开点击")).toBeVisible();
  const reset = app.getByRole("button", { name: "重置" });
  await reset.focus();
  for (const key of ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown", "ArrowLeft", "ArrowDown", "ArrowRight", "ArrowUp"])
    await page.keyboard.press(key);
  await expect(app.locator("output")).toHaveText("8");
  await reset.click();
  await expect(app.locator("output")).toHaveText("0");
});

// Keep the real sandbox, React and probes. Drop messages only from inspection
// frames and shorten watchdogs only in the parent, after opening the workbench.
const inspectionFrame = 'iframe[aria-hidden="true"][srcdoc]';
async function stallInspection(page, phase, failures = 2) {
  return page.evaluateHandle(({ selector, phase, failures }) => {
    const attempts = [];
    const timeout = window.setTimeout.bind(window);
    window.setTimeout = (fn, ms, ...args) =>
      timeout(fn, [9000, 12000, 30000].includes(ms) ? 1500 : ms, ...args);
    window.addEventListener("message", event => {
      const frame = document.querySelector(selector);
      if (!frame || event.source !== frame.contentWindow || !event.data?.uid) return;
      const { uid, type } = event.data;
      if (attempts.at(-1)?.uid !== uid) {
        const html = frame.srcdoc;
        attempts.push({ uid, script: html.slice(html.lastIndexOf("<script>")), events: [] });
      }
      attempts.at(-1).events.push(type);
      if (attempts.length <= failures && (phase === "startup" || type === "ready"))
        event.stopImmediatePropagation();
    }, true);
    return attempts;
  }, { selector: inspectionFrame, phase, failures });
}

async function expectSingleRetry(page, attempts) {
  const passes = await attempts.jsonValue();
  expect(passes).toHaveLength(2);
  expect(passes[0].script).toContain("__mount");
  expect(passes[1].script).toBe(passes[0].script);
  await expect(page.locator(inspectionFrame)).toHaveCount(0);
  return passes;
}

test("预览启动连续超时只重试同一份代码一次，不请求修复或保存项目", async ({ page }) => {
  const calls = await openWorkbench(page, [first], { configured: true, deepseek: true });
  const attempts = await stallInspection(page, "startup");
  await submit(page, "做一个任务清单");
  await expect(page.getByRole("alert")).toContainText("预览启动超时");
  await expect(page.getByRole("button", { name: "切换到 GLM" })).toHaveCount(0);
  await expect(page.getByRole("alert")).not.toContainText(/次修复|交互验证超时/);
  await expectSingleRetry(page, attempts);
  expect(calls).toHaveLength(1);
  await page.reload();
  await page.getByRole("button", { name: /最近项目/ }).click();
  await expect(page.getByText("还没有项目")).toBeVisible();
});

test("交互验证超时与启动超时分开提示，修改失败后保留旧版本和数据", async ({ page }) => {
  const calls = await openWorkbench(page, [first, second], { configured: false, deepseek: true });
  const app = preview(page);
  await submit(page, "做一个任务清单");
  await addTask(app, "保留记录");
  const attempts = await stallInspection(page, "interaction");
  await submit(page, "标题改为本周任务", true);
  await expect(page.getByRole("alert")).toContainText("交互验证超时");
  await expect(page.getByRole("alert")).not.toContainText(/次修复|预览启动超时/);
  const passes = await expectSingleRetry(page, attempts);
  for (const pass of passes)
    expect(pass.events).toEqual(expect.arrayContaining(["mounted", "checking", "progress"]));
  expect(calls).toHaveLength(2);
  await page.reload();
  await expect(page.locator(".version")).toHaveCount(1);
  await expect(app.getByRole("heading")).toHaveText("今日任务");
  await expect(app.getByRole("listitem")).toHaveText(["保留记录"]);
});

test("首次验证超时后重试成功，只生成并保存一次", async ({ page }) => {
  const calls = await openWorkbench(page, [first], { configured: false, deepseek: true });
  const attempts = await stallInspection(page, "startup", 1);
  await submit(page, "做一个任务清单");
  await expect(preview(page).getByRole("heading")).toHaveText("今日任务");
  await expectSingleRetry(page, attempts);
  expect(calls).toHaveLength(1);
  await expect(page.locator(".version")).toHaveCount(1);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("重新验证时可停止，立即清理检查框并保留需求", async ({ page }) => {
  const calls = await openWorkbench(page, [first], { configured: false, deepseek: true });
  const attempts = await stallInspection(page, "startup");
  await submit(page, "做一个任务清单");
  await expect(page.getByRole("status")).toContainText("重新验证");
  await expect.poll(() => attempts.evaluate(items => items.length)).toBe(2);
  await page.getByRole("button", { name: "停止" }).click();
  await expect(page.getByText("已停止生成")).toBeVisible();
  await expectSingleRetry(page, attempts);
  expect(calls).toHaveLength(1);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "应用需求" })).toHaveValue("做一个任务清单");
  await expect(page.getByRole("button", { name: "生成应用" })).toBeEnabled();
});

test("点击报错后请求修复，自动重放两步点击并过滤仍报错的版本", async ({ page }) => {
  const failing = `export default function App() {
    const [open, setOpen] = useState(false);
    const [n, setN] = useStoredState("claimed", 0);
    function claim() { throw Error("领取失败"); }
    return <main>
      <h1>领取记录</h1>
      <button onClick={() => setOpen(true)}>展开</button>
      {open && <button onClick={claim}>领取</button>}
      <p>已领取 {n}</p>
    </main>;
  }`;
  const stillFailing = failing.replace("领取失败", "重试仍失败");
  const working = failing.replace('throw Error("领取失败");', 'setN(n + 1);')
    .replace("领取记录", "领取记录已修复");
  const calls = await openWorkbench(page, [failing, stillFailing, working]);
  await submit(page, "做一个领取计数器");
  const app = preview(page);
  const claim = async () => {
    await app.getByRole("button", { name: "展开" }).click();
    await app.getByRole("button", { name: "领取" }).click();
  };
  await claim();
  await page.getByRole("button", { name: "修复运行错误" }).click();
  await expect(app.getByRole("heading")).toHaveText("领取记录已修复", { timeout: 12000 });
  expect(calls).toHaveLength(3);
  expect(calls[1].error).toContain("领取失败");
  expect(calls[2].error).toContain("重试仍失败");
  await expect(page.getByRole("button", { name: /App.jsx · V/ })).toHaveCount(2);
  await page.getByText(/验证记录 ·/).last().click();
  await expect(page.getByText("回放 2 步")).toBeVisible();
  await expect(app.getByText("已领取 0")).toBeVisible();
  await claim();
  await expect(app.getByText("已领取 1")).toBeVisible();
});

test("连续三次修复失败后停止，原版本和数据仍可用", async ({ page }) => {
  const invalid = 'export default function App() { throw Error("无法加载列表"); }';
  const calls = await openWorkbench(page, [first, ...Array(4).fill(invalid)]);
  const app = preview(page);
  await submit(page, "做一个任务清单");
  await addTask(app, "保留的记录");
  await submit(page, "增加搜索功能", true);
  await expect(page.getByRole("alert")).toContainText(/3 次修复.*已保留原版本/);
  expect(calls).toHaveLength(5);
  expect(calls[2].code).toBe(invalid);
  expect(calls[3].code).toBe(first);
  expect(calls[3].error).toContain("重复");
  for (const attempt of calls.slice(2)) expect(attempt.error).toContain("无法加载列表");
  await expect(app.getByRole("listitem")).toHaveText(["保留的记录"]);
  await page.reload();
  await expect(page.getByRole("button", { name: /App.jsx · V/ })).toHaveCount(1);
  await expect(app.getByRole("heading")).toHaveText("今日任务");
  await addTask(app, "还能添加");
  await expect(app.getByRole("listitem")).toHaveText(["保留的记录", "还能添加"]);
});

test("导出 HTML 后断网打开，包含原始记录，离线新增后刷新仍能读到", async ({ page, context }, info) => {
  await openWorkbench(page, [first]);
  await submit(page, "创建任务清单");
  await addTask(preview(page), "出发前检查");
  const file = await download(page, "下载 HTML");
  expect(file.suggestedFilename()).toMatch(/\.html$/);
  const path = info.outputPath("export.html");
  await file.saveAs(path);
  await context.setOffline(true);
  const standalone = await context.newPage();
  await standalone.goto(pathToFileURL(path).href);
  await expect(standalone.getByRole("listitem")).toHaveText(["出发前检查"]);
  await addTask(standalone, "离线任务");
  await standalone.reload();
  await expect(standalone.getByRole("listitem")).toHaveText(["出发前检查", "离线任务"]);
});

test("工程 ZIP 包含当前源码、项目记录和构建入口", async ({ page }) => {
  await openWorkbench(page, [first, second]);
  await submit(page, "创建任务清单");
  await addTask(preview(page), "同步资料");
  await submit(page, "改名为本周任务", true);
  await expect(preview(page).getByRole("heading")).toHaveText("本周任务");
  const file = await download(page, "下载工程 ZIP");
  expect(file.suggestedFilename()).toMatch(/\.zip$/);
  const archive = unzipSync(await readFile(await file.path()));
  const text = name => strFromU8(archive[name]);
  expect(text("src/App.tsx")).toBe(second);
  expect(JSON.parse(text("src/data.json")).tasks).toEqual(["同步资料"]);
  expect(text("src/main.jsx")).toContain("App.tsx");
  expect(JSON.parse(text("package.json")).scripts.build).toContain("vite build");
  expect(text("README.md")).toContain("npm run dev");
});

test("精选记账模板无需模型，新增支出更新余额、支出和趋势图", async ({ page }) => {
  const calls = await openWorkbench(page, []);
  await page.getByRole("button", { name: /个人记账本/ }).click();
  const app = preview(page);
  const balance = app.locator(".tile strong").first();
  const expense = app.locator(".tile strong").last();
  const amount = async el => Number((await el.innerText()).replace(/[^\d.-]/g, ""));
  const before = await amount(balance);
  const spent = await amount(expense);
  const points = app.locator("svg[viewBox='0 0 700 120'] circle");
  const count = await points.count();
  await app.getByPlaceholder("记录名称").fill("城际车票");
  await app.getByPlaceholder("金额").fill("36.50");
  await app.getByRole("button", { name: "添加记录" }).click();
  await expect(app.getByText("城际车票")).toBeVisible();
  expect(await amount(balance)).toBeCloseTo(before - 36.5);
  expect(await amount(expense)).toBeCloseTo(spent + 36.5);
  await expect(points).toHaveCount(count + 1);
  expect(calls).toHaveLength(0);
});

test("数值按钮即使无报错也要按指定步长变化，且撤销能还原", async ({ page }) => {
  const counter = (step) => 'export default function App(){const [n,set]=useState(0);return <main><output>{n}</output><button onClick={()=>set(n+' + step + ')}>补货</button><button onClick={()=>set(0)}>撤销</button></main>}';
  const calls = await openWorkbench(page, [counter(1),counter(12)]);
  await submit(page,"库存计数器，每次点“补货”加 12，支持撤销");
  const app = preview(page);
  await expect(app.locator("output")).toHaveText("0");
  expect(calls).toHaveLength(2);
  expect(calls[1].error).toContain("数值增加 12");
  await app.getByText("补货").click();
  await expect(app.locator("output")).toHaveText("12");
  await app.getByText("撤销").click();
  await expect(app.locator("output")).toHaveText("0");
});

test("网格辅助函数在打包后可独立运行，键盘与重置更新画面", async ({page}) => {
  const source = 'export default function App(){const {cells,score,reset}=ForgeKit.useGrid({width:5,height:3});return <main><div>{cells.join(",")}</div><output>{score}</output><button onClick={reset}>重置</button></main>}';
  const calls = await openWorkbench(page,[source]);
  await submit(page, "做一个方向键可操作的 5 列 3 行滑动网格，加入重置功能");
  const app = preview(page);
  const grid = app.locator('main > div');
  await expect(grid).toBeVisible();
  expect(calls).toHaveLength(1);
  const start = await grid.innerText();
  expect(start.split(",")).toHaveLength(15);
  await app.getByRole("button").focus();
  for(const key of ["ArrowUp","ArrowRight","ArrowDown","ArrowLeft"]) await page.keyboard.press(key);
  await expect(grid).not.toHaveText(start);
  await app.getByText("重置").click();
  await expect(app.locator("output")).toHaveText("0");
  expect((await grid.innerText()).split(",").filter(n => n !== "0")).toHaveLength(2);
});

test("通用历史记录可跨刷新撤销并重置", async ({page}) => {
  const source = 'export default function App(){ const {value, set, canUndo, undo, reset} = ForgeKit.useHistory("stock",0); return <main><output>{value}</output><button onClick={()=>set(value+12)}>补货</button><button disabled={!canUndo} onClick={undo}>撤销</button><button onClick={reset}>重置</button></main>}';
  const calls=await openWorkbench(page,[source]);
  await submit(page,"库存每次点“补货”加 12，刷新保留数据，支持撤销和重置");
  const app=preview(page);
  await app.getByText("补货").click();
  await app.getByText("补货").click();
  await expect(app.locator("output")).toHaveText("24");
  await page.reload();
  await expect(app.locator("output")).toHaveText("24");
  await app.getByText("撤销").click();
  await expect(app.locator("output")).toHaveText("12");
  await app.getByText("重置").click();
  await expect(app.locator("output")).toHaveText("0");
  expect(calls).toHaveLength(1);
});

test("拦截无效删除和无效恢复，允许待办移入回收站后保留原文", async ({ page }) => {
  const fixed = `export default function App() {
    const [tasks, setTasks] = useStoredState("tasks", []);
    function add(e) {
      e.preventDefault();
      const field = e.currentTarget.elements.task;
      setTasks([...tasks, { name: field.value, deleted: false }]);
      field.value = "";
    }
    function move(item, deleted) {
      setTasks(tasks.map(t => t === item ? { ...t, deleted } : t));
    }
    return <main>
      <form onSubmit={add}><input name="task" aria-label="任务名称" /><button>添加</button></form>
      <ul aria-label="待办">{tasks.filter(t => !t.deleted).map(item =>
        <li key={item.name}><span>{item.name}</span><button onClick={() => move(item, true)}>删除</button></li>)}</ul>
      <h2>回收站</h2>
      <ul aria-label="回收站">{tasks.filter(t => t.deleted).map(item =>
        <li key={item.name}><span>{item.name}</span><button onClick={() => move(item, false)}>恢复</button></li>)}</ul>
    </main>;
  }`;
  const calls = await openWorkbench(page, [
    fixed.replace("move(item, true)", "{}"),
    fixed.replace("move(item, false)", "{}"),
    fixed,
  ]);
  await submit(page, "待办清单，支持新增、删除到回收站和从回收站恢复");
  const app = preview(page);
  const active = app.getByRole("list", { name: "待办" });
  const trash = app.getByRole("list", { name: "回收站" });
  await expect(app.getByRole("heading", { name: "回收站" })).toBeVisible({ timeout: 12000 });
  expect(calls).toHaveLength(3);
  expect(calls[1].error).toContain("删除");
  expect(calls[2].error).toContain("恢复");
  await expect(app.getByRole("listitem")).toHaveCount(0);
  await addTask(app, "归还图书");
  await active.getByRole("button", { name: "删除" }).click();
  await expect(active).toBeEmpty();
  await expect(trash).toContainText("归还图书");
  await trash.getByRole("button", { name: "恢复" }).click();
  await expect(trash).toBeEmpty();
  await expect(active).toContainText("归还图书");
});

test("刷新后立即修改会等待服务配置，不会误用本地模板", async ({ page }) => {
  const calls = await openWorkbench(page, [first, second]);
  await submit(page, "创建可以新增任务的清单");
  const app = preview(page);
  await addTask(app, "夜跑");
  let release;
  const ready = new Promise(resolve => { release = resolve; });
  await page.route("**/api/generate", async route => {
    if (route.request().method() !== "GET") return route.fallback();
    await ready;
    return route.fulfill({ json: { configured: true } });
  });
  await page.reload();
  await expect(app.getByText("夜跑")).toBeVisible();
  await expect(page.getByTitle("选择生成方式")).toContainText("正在连接");
  await submit(page, "把今日任务改为本周任务", true);
  try {
    await expect(page.getByText("正在连接模型服务").first()).toBeVisible();
    expect(calls).toHaveLength(1);
  } finally { release(); }
  await expect(app.getByRole("heading")).toHaveText("本周任务");
  await expect(app.getByText("夜跑")).toBeVisible();
  expect(calls).toHaveLength(2);
  expect(calls[1].code).toBe(first);
});

test("旧任务的显示标签与筛选不符时，拦截修改并保护原始数据", async ({ page }) => {
  const addedField = `export default function App() {
    const [items,setItems] = useStoredState("tasks", []);
    const [priority,setPriority] = useState("中");
    const [filter,setFilter] = useState("全部");
    const value = t => t.priority ?? "中";
    function append(e) {
      e.preventDefault();
      setItems([...items, {name:e.target.elements.nameField.value, priority}]);
    }
    return <main>
      <form onSubmit={append}>
        <input name="nameField" />
        <select value={priority} onChange={e=>setPriority(e.target.value)}>
          <option>高</option><option>中</option><option>低</option>
        </select>
        <button>添加</button>
      </form>
      {["全部","高","中","低"].map(f=><button key={f} onClick={()=>setFilter(f)}>{f}</button>)}
      <ul>{items.filter(t=>filter==="全部"||value(t)===filter).map((t,i)=>
        <li key={i}>{t.name ?? t}<span>{value(t)}</span></li>)}</ul>
    </main>;
  }`;
  const brokenFilter = addedField.replace("value(t)===filter", "t.priority===filter");
  const calls = await openWorkbench(page, [first, brokenFilter, addedField]);
  await submit(page, "创建可新增的待办清单，刷新后保留数据");
  const app = preview(page);
  await addTask(app, "取快递");
  await submit(page, "增加优先级选择和筛选，保留原数据", true);
  const medium = app.getByRole("button", { name: "中", exact: true });
  await medium.click({timeout: 12000});
  await expect(app.getByRole("listitem")).toHaveText(["取快递中"]);
  expect(calls).toHaveLength(3);
  expect(calls[2].error).toContain("筛选不一致");
  expect(JSON.stringify(calls)).not.toContain("取快递");
  await expect(page.locator(".version")).toHaveCount(2);
});
