"use client";
import { useRef, useState, useEffect } from "react";
import { checkInteractions } from "./glm";
import { makeHTML } from "./sandbox";
import { records, persist, type Project } from "./store";
import { CircleAlert, RefreshCw } from "lucide-react";

export async function inspect(code: string, id: string, signal: AbortSignal) {
  checkInteractions(code);
  const uid = crypto.randomUUID();
  const html = await makeHTML(code, id, (await records(id)) || {}, uid, "inspect");
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const el = document.createElement("iframe");
    el.setAttribute("sandbox", "allow-scripts allow-forms");
    el.setAttribute("aria-hidden", "true");
    el.style.cssText =
      "position:fixed;width:800px;height:600px;top:-1000px;left:-1000px;visibility:hidden";
    const timer = setTimeout(() => finish("预览启动超时"), 9000);
    function finish(err?: string) {
      clearTimeout(timer);
      window.removeEventListener("message", receive);
      signal.removeEventListener("abort", abort);
      el.remove();
      if (err) reject(Error(err));
      else resolve();
    }
    function abort() {
      finish("生成已停止");
    }
    function receive(e: MessageEvent) {
      if (e.source !== el.contentWindow || e.data?.uid !== uid) return;
      if (e.data.type === "ready") {
        finish(e.data.unstyled ? "预览使用了未定义的样式类，请补齐布局和控件的内嵌 CSS。" : undefined);
      }
      if (e.data.type === "error") finish(String(e.data.message).slice(0, 500));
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
  onError: (s: string) => void;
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
    const fail = (s: string) => {
      if (live) {
        error(s);
        cb.current.onError(s);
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
      if (e.data.type === "error") fail(String(e.data.message).slice(0, 400));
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
