import { parse } from "acorn";
import { analyze } from "eslint-scope";

// Analyze the actual JS passed to __mount, after stripping types/JSX. This
// catches references inside event handlers even if they never run on mount.
const available = new Set((
  "exports require React useState useEffect useMemo useCallback useRef useStoredState Icons assets " +
  "undefined NaN Infinity globalThis window document navigator self location history screen " +
  "Object Array Boolean Number String Symbol BigInt RegExp Math Date JSON Set Map WeakSet WeakMap " +
  "Error TypeError RangeError DOMException SyntaxError AggregateError Promise Proxy Reflect Intl Atomics " +
  "parseInt parseFloat isNaN isFinite decodeURI encodeURI decodeURIComponent encodeURIComponent " +
  "console crypto performance structuredClone queueMicrotask requestAnimationFrame cancelAnimationFrame " +
  "setInterval clearInterval setTimeout clearTimeout addEventListener removeEventListener dispatchEvent " +
  "CustomEvent Event KeyboardEvent MouseEvent InputEvent File FileReader Blob Image Audio URL URLSearchParams " +
  "Uint8Array Uint8ClampedArray Uint16Array Uint32Array Int8Array Int16Array Int32Array Float32Array Float64Array " +
  "ArrayBuffer DataView TextEncoder TextDecoder AbortController AbortSignal FormData btoa atob Node NodeList Element " +
  "HTMLElement HTMLCanvasElement HTMLInputElement SVGElement DOMParser XMLSerializer CanvasRenderingContext2D " +
  "Path2D ImageData ResizeObserver MutationObserver IntersectionObserver getComputedStyle matchMedia CSS " +
  "innerWidth innerHeight devicePixelRatio scrollX scrollY scrollTo scrollBy"
).split(/\s+/));

export function checkBindings(js: string) {
  const ast = parse(js, { ecmaVersion: "latest", sourceType: "module", locations: true, ranges: true });
  const { globalScope } = analyze(ast, {
    ecmaVersion: 2024, sourceType: "module", optimistic: true, ignoreEval: true, fallback: "iteration",
  });
  const missing = new Map<string, number | undefined>();
  for (const { identifier } of globalScope.through) {
    if (!available.has(identifier.name) && !missing.has(identifier.name))
      missing.set(identifier.name, identifier.loc?.start.line);
  }
  if (missing.size) {
    throw Error("未定义或预览不支持的标识符 " + Array.from(missing).slice(0, 6)
      .map(([name, line]) => name + " (转译后第 " + line + " 行)").join("、") +
      "。请检查事件参数、闭包作用域和变量拼写，用明确声明的变量替换。");
  }
}

export type Action = { type: "key" | "click" | "input" | "change"; index: number; key?: string };
export function planChecks(request: string, source: string, replay: Action[] = []) {
  const arrows = /方向键|上下左右|arrow\s*keys?/i.test(request);
  const keys = arrows || /Arrow(Left|Up|Down|Right)/.test(source)
    ? ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown", "ArrowLeft", "ArrowDown", "ArrowRight", "ArrowUp"]
    : /[Ww][Aa][Ss][Dd]/.test(request) ? ["w", "a", "s", "d"] : [];
  if (/空格键|spacebar/i.test(request)) keys.push(" ");
  if (/回车键|enter key/i.test(request)) keys.push("Enter");
  const named = request.match(/(?:每次)?(?:点击|点|按下)\s*[“「『"']([^”」』"'\n]{1,24})[”」』"']\s*(?:增加|加|\+)\s*(\d{1,6})/);
  const tasks = /待办|任务清单|任务管理|todo\b/i.test(request);
  const add = tasks && /新增|添加|增加|增删|创建任务|\badd\b/i.test(request);
  return {
    search: /搜索|查找|关键[字词]|search\b/i.test(request) && !/取消搜索|删除搜索|不要搜索|去掉搜索/.test(request),
    increment: named ? { label: named[1], amount: Number(named[2]) } : null,
    undo: /撤销|撤回|undo/i.test(request),
    keys, arrows, add, tasks, replay: replay.slice(-12),
    priority: tasks && /优先级|priority/i.test(request) && !/删除优先级|取消优先级/.test(request),
    restart: /重开|重新开始|重置|restart|reset\b/i.test(request),
    remove: tasks && /删除|增删|delete\b/i.test(request),
    toggle: tasks && /勾选|标记|完成|check\b/i.test(request),
  };
}
export type Plan = ReturnType<typeof planChecks>;
export type Evidence = { checks: string[]; server: "passed" | "skipped" | "off"; repairs: number };
export async function serverCheck(js: string, plan: Plan, signal: AbortSignal): Promise<Evidence["server"]> {
  const res = await fetch("/api/validate", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ js, keys: plan.keys }), signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
  });
  if (!res.ok) throw new ValidatorUnavailable("服务端隔离检查暂时不可用，请稍后重试。");
  const result = await res.json() as { status: string; message?: string };
  if (result.status === "error") throw Error("隔离运行失败，" + String(result.message).slice(0, 440));
  if (result.status !== "passed" && result.status !== "skipped")
    throw new ValidatorUnavailable("隔离检查返回异常，请稍后重试。");
  return result.status;
}
export class ValidatorUnavailable extends Error {}
