export async function generate(
  prompt: string,
  code: string,
  error: string,
  key: string,
  signal: AbortSignal,
  progress: (size: number) => void,
) {
  const res = await fetch("/api/generate", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(key ? { "x-forge-key": key } : {}),
    },
    body: JSON.stringify({ prompt, code, error }),
    signal,
  });
  if (!res.ok || !res.body)
    throw Error(
      ((await res.json().catch(() => null)) as { error?: string } | null)
        ?.error || "请求失败，请检查网络。",
    );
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
  const blocks = Array.from(
    text.matchAll(
      /```(?:jsx|tsx|js|javascript|react|typescript)?\s*\n([\s\S]*?)```/gi,
    ),
  ).map((m) => m[1]);
  return (blocks.sort((a, b) => b.length - a.length)[0] || text).trim();
}
