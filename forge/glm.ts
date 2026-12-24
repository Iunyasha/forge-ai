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
  if (!/\buseStoredState\s*(?:<[^;]+?>\s*)?\(/.test(js)) {
    throw Error("需求明确要求刷新后保留数据。请把需要保存的业务状态从 useState(initial) 改为 useStoredState('稳定的字段名', initial)，使用它的 setter 更新数据，不要自行定义该 Hook。");
  }
}

export async function generate(
  prompt: string,
  code: string,
  error: string,
  key: string,
  signal: AbortSignal,
  progress: (size: number) => void,
  onModel?: (name: string) => void,
) {
  const request = wantsStorage(prompt) && prompt.length < 2200
    ? prompt + "\n保存要求：直接调用内置 useStoredState(固定字符串键, 初始值) 管理需要保存的数值或记录。仅临时输入用 useState。"
    : prompt;
  const res = await fetch("/api/generate", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(key ? { "x-forge-key": key } : {}),
    },
    body: JSON.stringify({ prompt: request, code, error }),
    signal,
  });
  if (!res.ok || !res.body)
    throw Error(
      ((await res.json().catch(() => null)) as { error?: string } | null)
        ?.error || "请求失败，请检查网络。",
    );
  onModel?.(res.headers.get("X-Forge-Model") === "glm-4-flash-250414"
    ? "GLM-4-Flash-250414" : "GLM-4.7-Flash");
  const stream = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "",
    text = "";
  while (true) {
    const { done, value } = await stream.read();
    pending += value || "";
    const lines = pending.split(/\r?\n/);
    pending = done ? "" : lines.pop() || "";
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const part = line.slice(5).trim();
      if (!part || part === "[DONE]") continue;
      const obj = JSON.parse(part);
      if (obj.error) throw Error("智谱服务中断，请重新生成。");
      const choice = obj.choices?.[0];
      if (choice?.finish_reason === "length")
        throw Error("代码超出输出长度，请拆分功能后重试。");
      text += choice?.delta?.content || "";
      progress(text.length);
    }
    if (done) break;
  }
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
