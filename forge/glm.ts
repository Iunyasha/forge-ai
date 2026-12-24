function executableText(code: string) {
  return code.replace(/\/\*[^]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`/g, " ");
}

// Apply only to explicit persistence requests. Short-lived UI state is valid.
function wantsStorage(prompt: string) {
  return !/(?:无需|不用|不必|不要|禁止)(?:保存|持久化)|(?:刷新|重载)(?:后)?(?:重置|清空|归零)/.test(prompt) &&
    /(?:刷新|重载|重新打开|下次打开|重启).{0,14}(?:保留|保存|记住|恢复|不丢|还在|仍在|不变|不清|不重置)|(?:持久化|自动保存|本地保存|保存到本地|跨会话|persist(?:ence|ent)?\b|survive (?:a )?(?:refresh|reload))/i.test(prompt);
}

export function checkStorage(prompt: string, code: string) {
  if (!wantsStorage(prompt)) return;
  const js = executableText(code);
  if (!/\b(?:useStoredState|ForgeKit\.useHistory)\s*(?:<[^;]+?>\s*)?\(/.test(js)) {
    throw Error("需求明确要求刷新后保留数据。请把需要保存的业务状态从 useState(initial) 改为 useStoredState('稳定的字段名', initial)，使用它的 setter 更新数据，不要自行定义该 Hook。");
  }
}

// Supply only the capabilities needed by this request. Each optional helper
// is also shipped in the offline document and the downloadable React project.
export function guidance(prompt: string, code: string) {
  const notes: string[] = [];
  if (wantsStorage(prompt)) notes.push("直接调用内置 useStoredState(固定字符串键, 初始值) 管理需要保存的数值或记录。");
  const grid = /数字合并|合并数字|合成数字|数字滑块|2048|滑动合并|ForgeKit\.(?:slide|useGrid)/i.test(prompt + code);
  if (grid) notes.push("内置全局 ForgeKit 已提供通用滑动网格 Hook。在 App 函数体第一行直接写 const {cells,score,move,reset,stuck}=ForgeKit.useGrid({width:4,height:4,initial:2,spawn:2,merge:true}); 宽高和初始数量按用户需求调整。它内部已经处理初始化、四个方向键和合并积分。不要重写逻辑、不要另加键盘事件、绝不能放进 useEffect。cells 是按行排列的一维数字数组，0为空。用 cells.map 渲染 CSS 网格，用 score 显示分数，重开按钮 onClick={reset}。可选的屏幕按钮用 move('ArrowLeft') 等。直接在 JSX 用 cells.some 判断是否达标，stuck 为无法移动，均页内显示，不要重复计算。禁止 alert。空格显示空白不要写 0。棋盘容器宽 min(86vw,380px)，正方形色块，每个按钮至少44像素。用简洁色板和留白，禁止加计时、搜索、表单等无关功能。");
  else if (/方向键|快捷键|键盘控制|ArrowLeft|ForgeKit\.useKeys/.test(prompt + code))
    notes.push("内置全局 ForgeKit 不要定义或导入。组件函数最外层直接调用 ForgeKit.useKeys(key=>{...})，不能放入 useEffect。它负责注册和清理监听，始终使用最新状态，key 是 ArrowLeft 等字符串。");
  if (/倒计时|计时器|秒表|番茄钟|ForgeKit\.useInterval/.test(prompt + code))
    notes.push("可直接使用内置全局 ForgeKit.useInterval(回调,毫秒)，暂停时传 null。不要重定义。");
  if (/搜索|查找|关键[字词]/.test(prompt)) notes.push("必须在新增表单外单独展示 <input type='search' placeholder='搜索'/>，新增 query 状态，并用 query 对当前列表实时过滤。清空 query 后恢复所有匹配当前筛选的记录。");
  if (/优先级/.test(prompt) && !/保留优先级/.test(prompt)) notes.push("在新增表单内使用高、中、低三项原生 select 并在添加时存储所选值，任务行显示实际优先级，已有数据默认中。独立筛选器使用按钮组。");
  if (/撤销|撤回/.test(prompt) && wantsStorage(prompt)) {
    const amount = prompt.match(/(?:增加|加|\+)\s*(\d{1,6})/);
    if (amount) notes.push("请直接在 App 组件最外层用全局内置 const {value,set,undo,reset,canUndo}=ForgeKit.useHistory('countHistory',0); 它封装 useStoredState 持久化和撤销历史。当前数值为 value，增加按钮 onClick={()=>set(value+" + amount[1] + ")}，不要引入输入框。撤销按钮 onClick={undo}，清零按钮 onClick={reset}。不要额外定义状态、useCallback 或计数逻辑。");
    else notes.push("操作历史也用 useStoredState 持久化，确保刷新后仍能撤销。");
  }
  if (/待办|任务清单|任务管理/.test(prompt)) notes.push("每条任务用 li、原生 input type=checkbox、文字删除按钮。添加按钮必须显示“添加”文本。");
  if (/每次|每点击|每按/.test(prompt)) notes.push("需求中按钮每次单击必须直接生效，使用唯一明确的文字，不能先选择再确认。数值用 output 展示，立即反映在页面上，不要给相反的操作使用同一名字。");
  if (code && notes.length) notes.push("本轮务必实现以下修改，不能仅返回旧源码：" + prompt.slice(0, 180));
  return notes.length ? ("\n实现约束\n" + notes.join("\n")).slice(0, Math.max(0, 2390 - prompt.length)) : "";
}

export async function generate(
  prompt: string,
  code: string,
  error: string,
  key: string,
  signal: AbortSignal,
  progress: (size: number) => void,
  onModel?: (name: string) => void,
  provider: "deepseek" | "glm" = "glm",
) {
  const request = prompt + guidance(prompt, code);
  const deepseek = provider === "deepseek";
  const res = await fetch("/api/generate", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(!deepseek && key ? { "x-forge-key": key } : {}),
    },
    body: JSON.stringify({ prompt: request, code, error, ...(deepseek ? { provider } : {}) }),
    signal,
  });
  if (!res.ok || !res.body)
    throw Error(
      ((await res.json().catch(() => null)) as { error?: string } | null)
        ?.error || "请求失败，请检查网络。",
    );
  const model = res.headers.get("X-Forge-Model");
  if (deepseek !== (model === "deepseek-v4-flash")) {
    await res.body.cancel();
    throw Error("服务返回的模型与所选模型不一致，请刷新后重试。");
  }
  onModel?.(deepseek ? "DeepSeek-V4-Flash" : model === "glm-4-flash-250414"
    ? "GLM-4-Flash-250414" : "GLM-4.7-Flash");
  const stream = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "",
    text = "", complete = false;
  while (true) {
    const { done, value } = await stream.read();
    pending += value || "";
    const lines = pending.split(/\r?\n/);
    pending = done ? "" : lines.pop() || "";
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const part = line.slice(5).trim();
      if (!part) continue;
      if (part === "[DONE]") { complete = true; continue; }
      const obj = JSON.parse(part);
      if (obj.error) throw Error(deepseek ? "DeepSeek 生成中断，未保存不完整的代码。" : "智谱服务中断，请重新生成。");
      const choice = obj.choices?.[0];
      if (choice?.finish_reason === "length")
        throw Error("代码超出输出长度，请拆分功能后重试。");
      text += choice?.delta?.content || "";
      progress(text.length);
    }
    if (done) break;
  }
  if (deepseek && !complete) throw Error("DeepSeek 输出未完成，请稍后重试。");
  if (!text.trim()) throw Error("没有收到应用代码，请稍后重试。");
  return extractComponent(text);
}

export function extractComponent(text: string) {
  const blocks = Array.from(
    text.matchAll(/^[ \t]*```([^\r\n`]*)\r?\n([\s\S]*?)```/gm),
    m => ({ language: m[1].trim().toLowerCase(), body: m[2].trim() }),
  );
  const js = blocks.filter(b => /^(jsx?|tsx?|react|javascript|typescript)?$/.test(b.language));
  const component = js.find(b => /export\s+default\b/.test(b.body)) || js[0];
  if (!component) return text.trim();
  // A separate CSS fence is part of the app too. Use textContent in the
  // sandbox and a quoted literal, never interpolate CSS as executable code.
  const css = blocks.filter(b => b.language === "css").map(b => b.body).join("\n");
  if (!css) return component.body;
  return component.body + "\n{ const sheet = document.createElement('style'); sheet.textContent = " +
    JSON.stringify(css) + "; document.head.appendChild(sheet); }";
}

// Usability check, not a security boundary. The browser sandbox stays in force.
export function checkInteractions(code: string) {
  const js = executableText(code);
  const blocked = js.match(/(?:^|[^.\w$])(?:(?:window|globalThis)\s*\.\s*)?(prompt|alert|confirm)\s*\(/);
  if (blocked) {
    throw Error("预览不支持 " + blocked[1] + "() 弹窗。请改用页内输入框、确认按钮或提示文字。");
  }
}
