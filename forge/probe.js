// Only run inside the disposable inspection frame. A submit button without
// any fields can open a form or create a row, but should never silently fail.
export async function probeAddAction(root) {
  const button = Array.from(root.querySelectorAll("form button:not(:disabled)")).find(b => {
    if (b.type !== "submit" || !b.form || !b.getClientRects().length) return false;
    if (b.form.querySelector("input,textarea,select,[contenteditable]")) return false;
    const label = (b.getAttribute("aria-label") || b.title || b.textContent).trim();
    return /^(?:[+＋]|新增|添加|新建|add\b|create\b)/i.test(label) || b.querySelector(".lucide-plus");
  });
  if (!button) return;
  // Also allow inputs outside the form bound via state or the form attribute.
  const fields = root.querySelectorAll("input:not([type=hidden]),textarea,select,[contenteditable]");
  if (Array.from(fields).some(el => el.getClientRects().length &&
    !/search|搜索|查找|筛选/i.test([el.type, el.placeholder, el.getAttribute("aria-label")].join(" ")))) return;
  const body = root.ownerDocument.body;
  const before = body.innerHTML;
  button.click();
  await new Promise(resolve => setTimeout(resolve, 180));
  if (body.innerHTML === before) {
    throw Error("新增按钮提交了空表单，点击后页面没有变化。请在新增表单中直接显示名称输入框和提交按钮，输入后能新增记录。");
  }
}

// Executed inside an inspection-only frame with an independent copy of data.
// Keep traces structural. Never send entered text, DOM text or app records.
const selectors = {
  click: 'button,[role=button],input[type="submit"],input[type="checkbox"],[role="checkbox"],[tabindex="0"]',
  input: 'input:not([type=checkbox]):not([type=radio]),textarea',
  change: 'select',
};
const keys = /^(?:Arrow(Left|Right|Up|Down)|Enter|Escape| |[wasdWASD])$/;
export function traceActions(root, trace) {
  const remember = action => {
    if (trace.length >= 12) trace.shift();
    trace.push(action);
  };
  window.addEventListener("keydown", event => {
    if (!keys.test(event.key) || event.altKey || event.metaKey || event.ctrlKey ||
        event.target?.closest?.('input,textarea,[contenteditable]')) return;
    remember({ type: "key", key: event.key, index: 0 });
  }, true);
  for (const [type, selector] of Object.entries(selectors)) {
    root.addEventListener(type, event => {
      const index = Array.from(root.querySelectorAll(selector)).indexOf(event.target.closest(selector));
      if (index < 0 || index > 500) return;
      if (type === "input" && trace.at(-1)?.type === type && trace.at(-1).index === index) return;
      remember({ type, index });
    }, true);
  }
}
const pause = (ms = 85) => new Promise(resolve => setTimeout(resolve, ms));
const label = element => [element.innerText, element.title, element.placeholder,
  element.getAttribute("aria-label"), element.querySelector("[aria-label]")?.getAttribute("aria-label"), element.name].filter(Boolean).join(" ").trim();
const visible = element => !element.disabled && element.getClientRects().length;
const testValue = "验收样例Q7";
// Compare displayed categories with filtered rows, including records created
// before the field existed. Keep row content inside the disposable frame.
async function verifyFilters(root, picker, step) {
  const normalize = text => text.trim().toLowerCase().replace(/\s+|优先级|priority/g, "");
  const options = [...picker.options].map(o => normalize(o.textContent)).filter(Boolean);
  if (options.length < 2 || options.length > 5 || new Set(options).size !== options.length) return false;
  const names = ["all", ...options];
  const match = (nodes, name) => nodes.find(n => {
    const value = normalize(n.textContent);
    return name === "all" ? /^(全部|所有|all)(任务)?$/.test(value) : value === name;
  });
  const filter = [...root.querySelectorAll("select")].find(s => s !== picker && visible(s) &&
    names.every(name => match([...s.options], name)));
  const buttons = () => [...root.querySelectorAll("button,[role=tab]")].filter(el =>
    visible(el) && !el.closest("li,tr,[role=listitem]"));
  if (!filter && !names.every(name => match(buttons(), name))) return false;
  const select = async name => {
    if (filter) {
      filter.value = match([...filter.options], name).value;
      filter.dispatchEvent(new Event("change", { bubbles: true }));
    } else match(buttons(), name)?.click();
    await pause(150);
  };
  const records = () => [...root.querySelectorAll("li,tr,[role=listitem]")].filter(visible);
  const key = row => row.textContent.replace(/\s/g, "");
  const all = records();
  if (!all.some(row => row.textContent.includes(testValue))) return false;
  const sample = all.slice(0, 60).map(row => {
    const tags = [...row.querySelectorAll("span,small,em,strong,b,td,div")].filter(el => !el.children.length)
      .map(el => normalize(el.textContent)).filter(text => options.includes(text));
    return { id: key(row), tag: tags.length === 1 ? tags[0] : "" };
  }).filter(item => item.tag);
  if (!sample.length) return false;
  step("核对新旧记录的分类筛选");
  for (const name of options) {
    await select(name);
    const shown = new Set(records().map(key));
    if (sample.some(item => shown.has(item.id) !== (item.tag === name)))
      throw Error("列表标签与筛选不一致。旧记录可能没有新增字段，请在渲染和筛选前对所有记录统一补全默认值，例如用 item.priority ?? 'medium'，展示与筛选使用同一份规范化数据。");
  }
  await select("all");
  const restored = new Set(records().map(key));
  if (sample.some(item => !restored.has(item.id))) throw Error("切回全部后，列表未恢复原有记录。");
  return true;
}
function enter(field, inputValue = testValue) {
  if (!field || !visible(field) || /password|file|hidden/.test(field.type)) return false;
  const value = field.tagName === "SELECT" ? [...field.options].find(o => !o.disabled && o.value && !o.selected)?.value
    : field.type === "number" ? String(Math.max(7, Number(field.min) || 0))
    : field.type === "date" ? "2026-01-02" : field.type === "email" ? "test@example.com" : inputValue;
  if (value === undefined) return false;
  // React tracks value assignments on each element. Use the native setter,
  // as a real user edit would, before dispatching the bubbling input event.
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value").set.call(field, value);
  field.dispatchEvent(new Event(field.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
  return true;
}
async function keypress(root, key) {
  const target = root.querySelector('[tabindex="0"]:not(button):not(input)') || document.body;
  const code = key === " " ? "Space" : key.length === 1 ? "Key" + key.toUpperCase() : key;
  const keyCode = ({ ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Enter: 13, " ": 32 })[key] || key.toUpperCase().charCodeAt(0);
  for (const type of ["keydown", "keyup"])
    target.dispatchEvent(new KeyboardEvent(type, { key, code, keyCode, which: keyCode, bubbles: true, cancelable: true }));
  await pause(100);
}
export async function probeActions(root, plan, step) {
  const checked = [];
  const buttons = () => [...root.querySelectorAll(selectors.click)].filter(visible);
  const find = regex => buttons().find(button => regex.test(label(button)));
  const state = () => root.innerHTML;
  const click = async button => { button.click(); await pause(145); };
  if (plan.replay.length) {
    for (const action of plan.replay) {
      step("回放 " + action.type + " " + (action.key || action.index + 1));
      if (action.type === "key") await keypress(root, action.key);
      else {
        const element = root.querySelectorAll(selectors[action.type])[action.index];
        if (!element || !visible(element)) throw Error("未找到原操作对应的控件，无法验证修复。请保留原有操作入口。");
        if (action.type === "click") await click(element);
        else { enter(element); await pause(); }
      }
    }
    checked.push("回放 " + plan.replay.length + " 步");
  }
  if (plan.increment) {
    step("检查指定按钮和数值变化");
    const { label: name, amount } = plan.increment;
    const pick = () => buttons().find(b => label(b).includes(name) && !/[-−]\s*\d/.test(label(b)));
    const numbers = () => [...root.querySelectorAll("p,span,strong,b,div,output,h1,h2,h3,h4,small")]
      .filter(el => !el.closest("button") && !el.children.length && visible(el))
      .flatMap(el => (el.innerText.replace(/,/g, "").match(/\d+(?:\.\d+)?/g) || []).map(Number));
    const before = numbers(), button = pick();
    if (!button) throw Error("找不到指定按钮，请使用原需求中的按钮文案。");
    await click(button);
    const after = numbers();
    if (before.length && after.length && !after.some((n,i) => n - before[i] === amount))
      throw Error("点击指定按钮后未检测到数值增加 " + amount + "。请用单独的文本元素展示变化的当前数值。");
    checked.push(before.length && after.length ? "已验证数值增加 " + amount : "点击指定按钮");
    if (plan.undo) {
      const undo = find(/撤销|撤回|上一步|undo/i);
      if (!undo) throw Error("没有找到可用的撤销按钮。");
      await click(undo);
      if (before.length && after.some((n,i) => n - before[i] === amount && numbers()[i] !== before[i]))
        throw Error("撤销没有恢复原数值，请记录上一步状态。");
      checked.push("撤销");
    }
  }
  if (plan.keys.length) {
    let changed = false;
    for (const key of plan.keys) {
      step("键盘 " + key);
      const before = state();
      await keypress(root, key);
      if (before !== state()) changed = true;
    }
    if (!changed && plan.arrows && !root.querySelector("canvas"))
      throw Error("方向键连续操作未改变画面，请在 window 监听 keydown 并更新 React 状态，确保无需先点击即可控制。");
    checked.push("按键 × " + plan.keys.length + (changed ? "，画面有变化" : "，未抛错"));
  }
  if (plan.restart) {
    step("重新开始");
    const restart = find(/重开|重来|重置|重新开始|再来|新游戏|新一局|restart|reset|new game/i);
    if (!restart && plan.arrows) throw Error("没有找到可点击的重开按钮，请提供文字或 aria-label。");
    if (restart) { await click(restart); checked.push("重开点击"); }
  }
  let priorityPicker;
  if (plan.priority) {
    step("优先级选择");
    const priority = [...root.querySelectorAll("select")].filter(visible).find(s =>
      !/筛选|过滤|全部|所有|filter|all/i.test(label(s)) && [/高|high/i,/中|medium/i,/低|low/i].every(r => r.test(s.textContent)));
    if (!priority) throw Error("无法在新增时选择优先级，请在新增表单里提供可选高、中、低的原生 select，下方保留独立的筛选。");
    const high = [...priority.options].find(o => /高|high/i.test(o.textContent));
    priority.value = high.value;
    priority.dispatchEvent(new Event("change", { bubbles: true }));
    await pause();
    if (priority.value !== high.value) throw Error("选择高优先级后控件没有保持选项。");
    priorityPicker = priority;
    checked.push("优先级选择");
  }
  const searchField = () => [...root.querySelectorAll(selectors.input)].find(f => visible(f) &&
    /search|搜索|查找|关键[字词]/i.test(f.type + " " + label(f)));
  if (plan.search && plan.tasks && !searchField())
    throw Error("本轮遗漏搜索功能。请在新增表单外添加 type=search 且 placeholder=搜索 的输入框，用关键词过滤列表并保留原有功能。");
  const fields = [...root.querySelectorAll(selectors.input)].filter(f => visible(f) &&
    !f.readOnly && !/search|搜索|查找|关键[字词]|筛选|password|hidden|file|range|color/i.test(f.type + " " + label(f)));
  const add = find(/^(添加|新增|新建|保存|记一笔|记录|提交|加入|[+＋]|add\b|save\b|create\b)/i)
    || fields[0]?.form?.querySelector('button:not([type=button])');
  if (fields.length && add) {
    step("填写表单并提交");
    for (const field of fields.slice(0, 4)) { enter(field); await pause(35); }
    const before = state();
    await click(add);
    const found = root.textContent.includes(testValue);
    if (plan.add && !found) throw Error("输入任务名称并添加后，列表没有显示新增任务。请检查表单绑定、筛选和提交逻辑。");
    if (found) checked.push("新增记录");
    else if (before !== state()) checked.push("表单提交有响应");
    if (found && priorityPicker && await verifyFilters(root, priorityPicker, step))
      checked.push("分类筛选与全部记录恢复");
    const row = () => {
      let el = [...root.querySelectorAll("li,td,p,span,div,label,strong")].reverse()
        .find(e => e.textContent.includes(testValue));
      const row = el?.closest('li,tr,[role=listitem],article');
      if (row) return row;
      while (el && el !== root && !el.querySelector('input[type=checkbox],button,[role=checkbox]')) el = el.parentElement;
      return el === root ? null : el;
    };
    if (found && plan.search && searchField()) {
      step("搜索并清除关键词");
      enter(searchField(), "NoMatch-QZ715");
      await pause(390);
      if (root.textContent.includes(testValue)) throw Error("输入不匹配的关键词后，列表仍显示不匹配的记录。请按名称实际过滤。");
      enter(searchField(), "");
      await pause(390);
      if (!root.textContent.includes(testValue)) throw Error("清空关键词后原记录没有恢复。");
      checked.push("关键词过滤与清空");
    }
    if (found && plan.toggle) {
      step("完成任务");
      const item = row();
      const toggle = item?.querySelector('input[type=checkbox],[role=checkbox]') ||
        [...(item?.querySelectorAll("button") || [])].find(b => /勾选|完成|check/i.test(label(b)));
      if (!toggle) throw Error("新增任务缺少完成控件，请使用可点击的原生复选框。");
      if (toggle) {
        const old = state(), wasChecked = toggle.checked;
        await click(toggle);
        if (toggle.checked === wasChecked && old === state()) throw Error("勾选完成后任务状态没有变化。");
        checked.push("勾选状态变化");
      }
    }
    if (found && plan.remove && root.textContent.includes(testValue)) {
      step("删除测试记录");
      const controls = () => [...(row()?.querySelectorAll("button,[role=button]") || [])].filter(visible);
      const deleteButton = () => controls().find(b =>
        /删除|移除|delete|remove|^×$/i.test(label(b)) || b.querySelector(".lucide-trash-2"));
      const restoreButton = () => controls().find(b => /恢复|撤回|撤销|还原|restore|undo/i.test(label(b)));
      const remove = deleteButton();
      if (!remove) throw Error("新增任务未找到删除按钮，请给每行添加可点击的文字删除按钮。");
      await click(remove);
      if (root.textContent.includes(testValue) && !restoreButton()) {
        const confirmButton = find(/^(确认|确定|是的|confirm)/i);
        if (confirmButton) await click(confirmButton);
      }
      // A trash row may keep the original label. Require a real transition
      // in both directions, not just a second copy or an unrelated undo link.
      if (root.textContent.includes(testValue)) {
        const restore = restoreButton();
        if (!restore || deleteButton() || root.textContent.split(testValue).length !== 2)
          throw Error("删除后测试任务仍然存在。");
        step("恢复已删除的记录");
        await click(restore);
        if (!deleteButton() || restoreButton() || root.textContent.split(testValue).length !== 2)
          throw Error("点击恢复后，测试任务没有回到可操作的列表。");
        checked.push("删除并恢复记录");
      } else checked.push("删除记录");
    }
  } else if (plan.add) {
    throw Error("未找到可填写的任务名称与添加按钮，请在首页提供可用的新增表单。");
  } else if (!plan.arrows && !plan.increment) {
    const primary = buttons().find(el => !/删除|移除|清空|下载|导出|复制|分享|delete|remove|export|download/i.test(label(el)));
    if (primary) {
      step("点击主控件");
      const before = state();
      await click(primary);
      checked.push(before === state() ? "点击未抛错" : "点击有响应");
    }
  }
  await pause(120);
  if (!root.childElementCount) throw Error("交互后预览变为空白。");
  return checked;
}
