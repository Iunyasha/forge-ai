import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { createKit, kitSource } from "../forge/kit.js";

const { slide, insert } = createKit({});

test("非方形矩阵按行列独立移动，四个方向不改变原数据", () => {
  const cells = Object.freeze([1, 0, 1, 1, 3, 4]);
  for (const [key, expected] of [
    ["ArrowLeft", [2, 0, 0, 1, 3, 4]],
    ["right", [0, 0, 2, 1, 3, 4]],
    ["UP", [2, 3, 1, 0, 0, 4]],
    ["ArrowDown", [0, 0, 1, 2, 3, 4]],
  ]) {
    assert.deepEqual(slide(cells, 3, key), { cells: expected, points: 2, changed: true }, key);
  }
});

test("相同值从移动端两两合并，结果不在同次移动中再次合并", () => {
  const cells = [3, 3, 3, 3, 6, 0, 6];
  assert.deepEqual(slide(cells, 7, "left"), {
    cells: [6, 6, 12, 0, 0, 0, 0], points: 24, changed: true,
  });
  assert.deepEqual(slide([3, 3, 3, 0], 1, "down"), {
    cells: [0, 0, 3, 6], points: 6, changed: true,
  });
  assert.deepEqual(slide([5, 0, 5, 9], 4, "right", false), {
    cells: [0, 5, 5, 9], points: 0, changed: true,
  });
});

test("反向移动可复原无碰撞数据，触边和无效按键不计分，拒绝错误尺寸", () => {
  const original = Object.freeze([0, 1, 2, 0, 0, 3]);
  const moved = slide(original, 3, "left");
  assert.deepEqual(slide(moved.cells, 3, "right").cells, original);
  for (const key of ["ArrowRight", "Enter", ""]) {
    const result = slide(original, 3, key);
    assert.deepEqual(result, { cells: original, changed: false, points: 0 });
    assert.notEqual(result.cells, original);
  }
  for (const width of [0, -1, 1.5, 4]) {
    assert.throws(() => slide(original, width, "up"), /宽度/);
  }
});

test("插入仅选取空位，填满后返回独立副本", t => {
  const cells = Object.freeze([8, 0, 7, 0, 2]);
  const random = t.mock.method(Math, "random", () => 0);
  assert.deepEqual(insert(cells, 9), [8, 9, 7, 0, 2]);
  random.mock.mockImplementation(() => 0.999);
  assert.deepEqual(insert(cells, 9), [8, 0, 7, 9, 2]);
  const full = Object.freeze([8, 7, 2]);
  const copy = insert(full, 9);
  assert.deepEqual(copy, full);
  assert.notEqual(copy, full);
  assert.equal(random.mock.callCount(), 2);
});

test("嵌入预览和导出工程的源码可独立加载，计算结果与模块一致", () => {
  const result = runInNewContext(kitSource + 'ForgeKit.slide([0,7,7,2], 2, "down")', { React: {} });
  assert.deepEqual(structuredClone(result), slide([0, 7, 7, 2], 2, "down"));
});

// Each hook has one ref and one effect. Simulate rerenders and effect teardown
// without relying on a DOM renderer or wall-clock delays.
function mountHook(name) {
  let ref, previous, cleanup;
  const kit = createKit({
    useRef(initial) {
      return ref ??= { current: initial };
    },
    useEffect(setup, deps) {
      if (previous && previous.length === deps.length &&
          deps.every((value, i) => Object.is(value, previous[i]))) return;
      cleanup?.();
      cleanup = setup();
      previous = deps;
    },
  });
  return { render: kit[name], unmount: () => cleanup?.() };
}

test("键盘监听复用最新回调，跳过输入区和组合键，卸载后解除监听", t => {
  const target = new EventTarget();
  globalThis.window = target;
  t.after(() => { delete globalThis.window; });
  const add = t.mock.method(target, "addEventListener");
  const hook = mountHook("useKeys");
  const events = [];
  function press(key, modifiers = {}) {
    const event = Object.assign(new Event("keydown", { cancelable: true }), { key }, modifiers);
    target.dispatchEvent(event);
    return event;
  }
  hook.render(key => events.push("first:" + key));
  assert.equal(press("ArrowLeft").defaultPrevented, true);
  hook.render((key, event) => events.push("latest:" + key + "/" + event.type));
  assert.equal(press("a").defaultPrevented, false);
  assert.equal(add.mock.callCount(), 1);
  for (const modifier of ["ctrlKey", "altKey", "metaKey"]) {
    assert.equal(press("ArrowUp", { [modifier]: true }).defaultPrevented, false);
  }
  target.closest = selector => selector.includes("input");
  assert.equal(press("ArrowDown").defaultPrevented, false);
  delete target.closest;
  hook.unmount();
  assert.equal(press("ArrowRight").defaultPrevented, false);
  assert.deepEqual(events, ["first:ArrowLeft", "latest:a/keydown"]);
});

test("定时器保持最新回调，变更周期、暂停和卸载后不遗留旧任务", t => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const hook = mountHook("useInterval");
  const calls = [];
  hook.render(() => calls.push("old"), 5);
  t.mock.timers.tick(19);
  assert.deepEqual(calls, []);
  hook.render(() => calls.push("latest"), 5);
  t.mock.timers.tick(1);
  assert.deepEqual(calls, ["latest"]);
  hook.render(() => calls.push("changed"), 50);
  t.mock.timers.tick(50);
  hook.render(() => calls.push("paused"), null);
  t.mock.timers.tick(500);
  hook.render(() => calls.push("resumed"), 30);
  t.mock.timers.tick(30);
  hook.unmount();
  t.mock.timers.tick(500);
  assert.deepEqual(calls, ["latest", "changed", "resumed"]);
});
