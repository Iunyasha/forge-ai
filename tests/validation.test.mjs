import { test } from "node:test";
import assert from "node:assert/strict";
import { checkBindings, planChecks, serverCheck, ValidatorUnavailable } from "../forge/validation.ts";
import { compileJS } from "../forge/sandbox.ts";
import { demos, local } from "../forge/templates.ts";

test("事件回调内缺失的变量和同一作用域重复声明均在启动前拒绝", async () => {
  const js = await compileJS("export default function App(){ return <button onClick={()=>setValue(term)} />; }");
  assert.throws(() => checkBindings(js), /setValue.*term/);
  assert.throws(() => checkBindings("function update(){let next=0;const next=1}"), /already been declared/);
  checkBindings("function update(next){if(next){let next=2; return next}}");
});
test("模板、闭包、对象属性与 TypeScript 类型不误报", async () => {
  for (const demo of demos) checkBindings(await compileJS(local(demo.prompt, "", demo.id).code));
  checkBindings(await compileJS("export default function App(){const [n,set]=useState<number>(0);return <button onClick={()=>set(v=>v+1)}>{n}</button>}"));
});
test("从功能描述和源代码推导交互，不依赖应用名称", () => {
  assert.equal(planChecks("左右方向键切换演示文稿，支持重开", "").keys.length, 8);
  assert.equal(planChecks("加大字号", "e.key==='ArrowLeft'").keys[2], "ArrowRight");
  assert.equal(planChecks("待办清单可新增、勾选、删除和选择优先级", "").priority, true);
  assert.deepEqual(planChecks("做一张名片", "").keys, []);
});
test("隔离验证只发送转译结果和受限键位，区分运行错误、跳过和服务失败", async t => {
  const plan = planChecks("方向键移动", "", [{type: "click", index: 0}]);
  let status = "passed";
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.equal(url, "/api/validate");
    assert.deepEqual(JSON.parse(opts.body), {js:"sample", keys:plan.keys});
    return status === "busy" ? new Response("", { status: 429 }) : Response.json({status,message:"故障"});
  });
  const run = () => serverCheck("sample", plan, new AbortController().signal);
  assert.equal(await run(), "passed");
  status = "skipped"; assert.equal(await run(), "skipped");
  status = "error"; await assert.rejects(run, /隔离运行失败/);
  status = "busy"; await assert.rejects(run, ValidatorUnavailable);
});
test("数值记录、带撤销的修改和明确选择临时状态使用不同指引", async () => {
  const {guidance,checkStorage} = await import("../forge/glm.ts");
  const request = "库存每次点“补货”加 12，刷新保留数据，支持撤销";
  assert.match(guidance(request,""), /set\(value\+12\)/);
  assert.doesNotMatch(guidance("每次加12，撤销，刷新重置",""), /useHistory/);
  checkStorage(request,'const {value} = ForgeKit.useHistory("stock",0)');
});
