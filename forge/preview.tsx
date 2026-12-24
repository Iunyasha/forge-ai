"use client";
import { useRef, useState, useEffect } from "react";
import { checkInteractions } from "./glm";
import { compileJS, makeHTML } from "./sandbox";
import { checkBindings, planChecks, serverCheck, ValidatorUnavailable, type Action, type Evidence } from "./validation";
import { records, persist, type Project } from "./store";
import { CircleAlert, RefreshCw } from "lucide-react";

export async function inspect(
  code: string, id: string, signal: AbortSignal, request: string, replay: Action[],
  backend: boolean, stage: (label: string) => void,
): Promise<Evidence> {
  checkInteractions(code);
  const js = await compileJS(code);
  checkBindings(js);
  signal.throwIfAborted();
  const plan = planChecks(request, code, replay);
  let server: Evidence["server"] = "off";
  if (backend) {
    stage("在服务端隔离试运行");
    try {
      server = await serverCheck(js, plan, signal);
    } catch (err) {
      if (err instanceof TypeError || err instanceof DOMException)
        throw new ValidatorUnavailable("隔离检查连接失败，请稍后重试。");
      throw err;
    }
  }
  const data = (await records(id)) || {};
  const label = replay.length ? "重放操作，验证修复" : "在独立预览中测试交互";
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted();
    const prefix = attempt ? "用原代码重新验证 · " : "";
    stage(prefix + "正在启动预览");
    const uid = crypto.randomUUID();
    const html = await makeHTML(code, id, data, uid, "inspect", { js, plan });
    signal.throwIfAborted();
    try {
      const checks = await inspectFrame(html, uid, signal, () => stage(prefix + label));
      return { checks, server, repairs: 0 };
    } catch (error) {
      if (!(error instanceof PreviewTimeout) || attempt > 0) throw error;
    }
  }
}

// A missed browser deadline is not a code diagnostic. Retry locally, never
// send it to the model as a repair request.
class PreviewTimeout extends ValidatorUnavailable {}

function inspectFrame(html: string, uid: string, signal: AbortSignal, onChecking: () => void) {
  return new Promise<string[]>((resolve, reject) => {
    const el = document.createElement("iframe");
    el.setAttribute("sandbox", "allow-scripts allow-forms");
    el.setAttribute("aria-hidden", "true");
    el.inert = true;
    el.tabIndex = -1;
    // Offscreen or visibility:hidden cross-origin frames can throttle every
    // probe to one wake-up per second even when the host tab is foregrounded.
    el.style.cssText =
      "position:fixed;width:800px;height:600px;top:0;left:0;opacity:0;pointer-events:none;border:0";
    let checking = false;
    let settled = false;
    let timer = setTimeout(timeout, 9000);
    let deadline: ReturnType<typeof setTimeout> | undefined;
    function timeout() {
      const phase = checking ? "交互验证" : "预览启动";
      finish(new PreviewTimeout(phase + "超时。用原代码重试一次后仍未完成，未保存新版本。请保持页面在前台后重试。"));
    }
    function finish(err?: Error, checks: string[] = []) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(deadline);
      window.removeEventListener("message", receive);
      signal.removeEventListener("abort", abort);
      el.remove();
      if (err) reject(err);
      else resolve(checks);
    }
    function abort() {
      finish(Error("生成已停止"));
    }
    function receive(e: MessageEvent) {
      if (e.source !== el.contentWindow || e.data?.uid !== uid) return;
      const { type } = e.data;
      if (type === "mounted" && !checking) {
        checking = true;
        onChecking();
        deadline = setTimeout(timeout, 30000);
      }
      if (checking && (type === "mounted" || type === "checking" || type === "progress")) {
        clearTimeout(timer);
        timer = setTimeout(timeout, 12000);
      }
      if (type === "ready") {
        const checks = Array.isArray(e.data.checks) ? e.data.checks.slice(0, 12)
          .filter((x: unknown) => typeof x === "string" && x.length < 64) : [];
        finish(e.data.unstyled ? Error("预览使用了未定义的样式类，请补齐布局和控件的内嵌 CSS。") : undefined, checks);
      }
      if (type === "error") finish(Error((String(e.data.message) + "\n" + String(e.data.stack || "")).slice(0, 540)));
    }
    signal.addEventListener("abort", abort);
    window.addEventListener("message", receive);
    el.srcdoc = html;
    document.body.appendChild(el);
  });
}
export function Preview({
  p,
  onError,
  notice,
}: {
  p: Project;
  onError: (s: string, trace: Action[]) => void;
  notice: (s: string) => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [err, error] = useState("");
  const [ready, show] = useState(false);
  const code = p.versions[p.current].code;
  const cb = useRef({ onError, notice });
  useEffect(() => {
    cb.current = { onError, notice };
  }, [onError, notice]);
  useEffect(() => {
    const uid = crypto.randomUUID();
    let live = true;
    const fail = (s: string, trace: Action[] = [], stack = "") => {
      if (live) {
        error(s);
        cb.current.onError((s + "\n" + stack).trim().slice(0, 460), trace);
      }
    };
    function receive(e: MessageEvent) {
      if (
        !live ||
        e.source !== frame.current?.contentWindow ||
        e.data?.uid !== uid
      )
        return;
      if (e.data.type === "ready") show(true);
      if (e.data.type === "error") {
        const actions: Action[] = [];
        if (Array.isArray(e.data.trace)) for (const item of e.data.trace.slice(-12)) {
          if (item?.type === "key" && /^(?:Arrow(Up|Down|Left|Right)|Enter|Escape| |[wasdWASD])$/.test(item.key))
            actions.push({ type: "key", key: String(item.key), index: 0 });
          else if (["click", "input", "change"].includes(item?.type) &&
                   Number.isInteger(item.index) && item.index >= 0 && item.index <= 500)
            actions.push({ type: item.type, index: item.index });
        }
        fail(String(e.data.message).slice(0, 400), actions, String(e.data.stack || ""));
      }
      if (e.data.type === "save") {
        try {
          const blob = JSON.stringify(e.data.values);
          if (blob.length > 1500000) throw Error();
          persist(p.id, JSON.parse(blob)).catch(() =>
            cb.current.notice("应用数据保存失败，请检查浏览器存储空间"),
          );
        } catch {
          cb.current.notice("数据无法保存，单个应用最多支持 150 万字符");
        }
      }
    }
    window.addEventListener("message", receive);
    records(p.id)
      .then((data) => makeHTML(code, p.id, data || {}, uid))
      .then((html) => {
        if (live && frame.current) frame.current.srcdoc = html;
      })
      .catch((e) => fail(e.message));
    return () => {
      live = false;
      window.removeEventListener("message", receive);
    };
  }, [p.id, code]);
  return (
    <>
      <iframe
        ref={frame}
        sandbox="allow-scripts allow-forms"
        title="应用预览"
        referrerPolicy="no-referrer"
      />
      {err ? (
        <div className="failure">
          <CircleAlert />
          {err}
        </div>
      ) : (
        !ready && (
          <div className="failure">
            <RefreshCw className="spin" />
            正在载入应用
          </div>
        )
      )}
    </>
  );
}
export async function downloadApp(p: Project) {
  const data = await records(p.id);
  const html = await makeHTML(
    p.versions[p.current].code,
    p.id,
    data || {},
    crypto.randomUUID(),
    "standalone",
  );
  const url = URL.createObjectURL(
    new Blob([html], { type: "text/html;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.download = p.name.replace(/[^a-zA-Z0-9_\u4e00-\u9fa5-]/g, "_") + ".html";
  a.href = url;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
