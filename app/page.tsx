"use client";
import { useState, useEffect, useRef, useCallback } from "react";
import {
  X,
  FolderClosed,
  ChevronDown,
  ChevronRight,
  RefreshCw,
  Check,
  CheckCircle2,
  Sparkles,
  PanelLeft,
  History,
  Monitor,
  Smartphone,
  Code2,
  Eye,
  Maximize2,
  Minimize2,
  Download,
  Trash2,
  LoaderCircle,
  CircleHelp,
  Square,
  FileCode2,
  Plus,
  Copy,
  Zap,
  Cpu,
  Settings,
  CircleAlert,
  RotateCcw,
  Wallet,
  Timer,
  ListChecks,
  BookImage,
  LayoutGrid,
  Send,
  CornerDownLeft,
} from "lucide-react";
import { Waves, Gallery, Cover } from "../forge/gallery";
import { inspect, Preview, downloadApp } from "../forge/preview";
import { downloadProject } from "../forge/export";
import { ValidatorUnavailable, type Action, type Evidence } from "../forge/validation";
import { demos, local } from "../forge/templates";
import { checkStorage, generate } from "../forge/glm";
import { projects, save, remove, type Project } from "../forge/store";

const MODEL = "GLM-4.7-Flash";
const DEEPSEEK = "DeepSeek-V4-Flash";
type Provider = "deepseek" | "glm";
type Availability = { glm: boolean; deepseek: boolean };
const preferenceKey = "forge.provider";
function selectProvider(available: Availability, preferred: Provider | null) {
  if (preferred && available[preferred]) return preferred;
  return available.deepseek ? "deepseek" : available.glm ? "glm" : null;
}
const EXAMPLE_PROMPT = "帮我做一个每月记账本";
const icons = [Wallet, BookImage, Timer, ListChecks, Zap];
const chips = [0, 3, 2, 1, 4];
const format = (n: number) =>
  new Date(n).toLocaleString("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
function Mark() {
  return <img src="/favicon.svg" alt="" width="34" height="34" />;
}
function Stars() {
  return (
    <svg viewBox="0 0 56 52" width="54" height="50" aria-hidden>
      <defs>
        <linearGradient id="flame" x1="0" y1="0" x2=".9" y2="1">
          <stop stopColor="#8edbff" />
          <stop offset=".5" stopColor="#447aff" />
          <stop offset="1" stopColor="#3f46f4" />
        </linearGradient>
      </defs>
      <path
        fill="url(#flame)"
        d="M20 8Q23 24 38 27Q42 28 38 30Q23 33 20 48Q19 52 17 48Q14 33 1 30Q-2 28 1 27Q15 23 17 8Q19 4 20 8M43 1Q44 9 53 11Q55 12 53 13Q45 14 43 23Q42 26 41 23Q39 15 31 13Q29 12 31 11Q39 9 41 1Q42-1 43 1"
      />
    </svg>
  );
}
type Modal =
  | "settings"
  | "projects"
  | "history"
  | "help"
  | "export"
  | "delete"
  | null;
export default function Home() {
  const [all, setAll] = useState<Project[]>([]),
    [active, setActive] = useState("");
  const p = all.find((x) => x.id === active),
    v = p?.versions[p.current];
  const [text, input] = useState(""),
    [modal, setModal] = useState<Modal>(null),
    [toast, msg] = useState("");
  const [status, stage] = useState(""),
    [waiting, pending] = useState(""),
    [failure, fail] = useState<string | ValidatorUnavailable>(""),
    [runtime, report] = useState("");
  const [mobile, phone] = useState(false),
    [fullscreen, expand] = useState(false),
    [hide, collapse] = useState(false),
    [tab, setTab] = useState<"preview" | "code">("preview");
  const [nonce, reload] = useState(0),
    [draftOverride, edit] = useState<string | null>(null),
    [more, moreDemos] = useState(false),
    [mine, showMine] = useState(false);
  const [config, setConfig] = useState<Availability | null | "error">(null),
    [preferred, prefer] = useState<Provider | null>(() => {
      if (typeof window === "undefined") return null;
      try {
        const saved = localStorage.getItem(preferenceKey);
        return saved === "glm" || saved === "deepseek" ? saved : null;
      } catch { return null; }
    }),
    [secret, setSecret] = useState(""),
    [entry, setEntry] = useState(""),
    [offline, setOffline] = useState(false);
  const [removeId, target] = useState(""),
    [filter, search] = useState("");
  const validator = useRef(false);
  const configRequest = useRef<Promise<Availability | null> | null>(null);
  const loadConfig = useCallback(() => {
    if (configRequest.current) return configRequest.current;
    setConfig(null);
    const request = fetch("/api/generate", { cache: "no-store", signal: AbortSignal.timeout(10000) })
      .then(async response => {
        if (!response.ok) throw Error();
        const info = await response.json() as { configured?: unknown; validator?: unknown; deepseek?: unknown };
        if (typeof info.configured !== "boolean") throw Error();
        validator.current = info.validator === true;
        const available = { glm: info.configured, deepseek: info.deepseek === true };
        setConfig(available);
        return available;
      })
      .catch(() => { setConfig("error"); return null; })
      .finally(() => { configRequest.current = null; });
    configRequest.current = request;
    return request;
  }, []);
  const replay = useRef<Action[]>([]);
  const cancel = useRef<AbortController | null>(null),
    textarea = useRef<HTMLTextAreaElement>(null),
    chat = useRef<HTMLDivElement>(null);
  const available = config && config !== "error" ? config : null;
  const hasGLM = Boolean(available?.glm || secret);
  const provider = offline ? null : selectProvider({
    glm: hasGLM, deepseek: Boolean(available?.deepseek),
  }, preferred);
  const glm = provider === "glm", deepseek = provider === "deepseek";
  const draft = draftOverride ?? v?.code ?? "";
  const dialog = useCallback((next: Modal) => {
    setModal(next);
    if (next !== "settings") setEntry("");
    if (next !== "projects") search("");
  }, []);
  const localMode = offline || (!!available && !provider);
  const mode = deepseek ? DEEPSEEK : glm ? MODEL : localMode ? "本地模板" : config === "error" ? "连接失败" : "正在连接";
  const working = Boolean(status);
  // Never replace a custom request or an existing project with a sample.
  const alternative = !p && provider ? demos.find(d =>
    d.prompt === text.trim() || (text.trim() === EXAMPLE_PROMPT && d.id === "money")
  ) : undefined;
  const slowMessage = (deepseek ? "DeepSeek" : "智谱") + "响应较慢，可以继续等待。";
  useEffect(() => {
    if (status !== "正在生成 React 代码" && !/^正在修复代码 \d+\/\d+$/.test(status)) return;
    const timer = window.setTimeout(() => {
      stage(current => current === status ? slowMessage : current);
    }, 15000);
    return () => clearTimeout(timer);
  }, [status, slowMessage]);
  useEffect(() => {
    projects()
      .then((list) => {
        setAll(list);
        setActive(location.hash.slice(1));
        if (location.hash && window.innerWidth <= 760) collapse(true);
      })
      .catch(() => fail("浏览器无法打开项目存储，请检查隐私设置。"));
    void loadConfig();
    const change = () => {
      cancel.current?.abort();
      edit(null);
      setActive(location.hash.slice(1));
      dialog(null);
      setTab("preview");
      fail("");
      report("");
      input("");
      expand(false);
      collapse(!!location.hash && window.innerWidth <= 760);
    };
    function esc(e: KeyboardEvent) {
      if (e.key === "Escape") {
        dialog(null);
        expand(false);
      }
    }
    window.addEventListener("popstate", change);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("popstate", change);
      window.removeEventListener("keydown", esc);
    };
  }, [dialog, loadConfig]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => msg(""), 3000);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    if (chat.current) chat.current.scrollTop = chat.current.scrollHeight;
  }, [p, working, failure]);
  function go(id = "") {
    if (working) cancel.current?.abort();
    history.pushState(null, "", location.pathname + (id ? "#" + id : ""));
    setActive(id);
    edit(null);
    fail("");
    report("");
    input("");
    expand(false);
    collapse(false);
    setTab("preview");
    dialog(null);
    phone(false);
    showMine(false);
    if (id && window.innerWidth <= 760) collapse(true);
  }
  async function commit(project: Project) {
    await save(project);
    setAll((prev) => [project, ...prev.filter((x) => x.id !== project.id)]);
  }
  async function run(example = "", manual = false, fix = false) {
    if (cancel.current) return;
    const template = demos.find((d) => d.id === example);
    const request = manual
      ? "手动编辑应用代码"
      : fix
        ? "修复预览中发现的运行错误"
        : template?.prompt || text.trim();
    if (!request) {
      if (!manual) {
        textarea.current?.focus();
        fail("写下你想做的应用，或者点下方示例填入需求。");
      }
      return;
    }
    const ctrl = new AbortController(),
      signal = ctrl.signal;
    cancel.current = ctrl;
    const id = p?.id || crypto.randomUUID();
    let code = "",
      summary = "",
      name = p?.name || request.slice(0, 18),
      kind = p?.kind || "custom",
      source = mode;
    pending(request);
    stage("准备工作区");
    fail("");
    dialog(null);
    try {
      // IndexedDB can restore a project before the server's model settings arrive.
      // Keep the user's first edit pending instead of sending it to a template.
      let selected = manual || template ? null : provider;
      if (!manual && !template && !provider && !localMode) {
        stage("正在连接模型服务");
        const ready = await loadConfig();
        signal.throwIfAborted();
        if (ready === null) throw Error("暂时无法读取模型配置。请重试，或在设置中手动选择本地模板。");
        selected = selectProvider(ready, preferred);
        source = selected === "deepseek" ? DEEPSEEK : selected ? MODEL : "本地模板";
      }
      const ai = selected !== null;
      if (manual) {
        code = draft;
        summary = "已检查并应用代码修改。";
        source = "代码编辑";
      } else if (!ai) {
        const result = local(request, v?.code, example || p?.kind);
        ({ code, summary, name, kind } = result);
        source = "本地模板";
      }
      const actions = fix ? replay.current : [];
      const trace = actions.map(a => a.key || a.type + "#" + (a.index + 1)).join(" → ");
      const original = p?.versions[0]?.request || "";
      const previous = v?.request || "";
      const goal = [original, previous, request].filter((line, i, arr) =>
        line && arr.indexOf(line) === i).join("\n");
      const modelRequest = fix ? (request + "\n保留原有功能，最初需求为 " + original.slice(0, 1000) +
        "\n最近要求为 " + previous.slice(0, 900)) : request;
      const initial = fix ? (trace ? "触发步骤 " + trace + "\n" : "") + runtime : "";
      let repair = initial;
      let evidence: Evidence | undefined;
      const rejected = new Set<string>();
      // Charge a user-triggered repair against the same per-request budget.
      const maxRepairs = selected === "deepseek" ? 1 : 3;
      const lastPass = ai ? maxRepairs - Number(fix) : 0;
      for (let pass = 0; pass <= lastPass; pass++) {
        const count = pass + Number(fix);
        if (selected) {
          const title = repair ? "正在修复代码 " + count + "/" + maxRepairs : "正在生成 React 代码";
          stage(title);
          try {
            code = await generate(
              modelRequest, code || v?.code || "", repair, selected === "glm" ? secret : "", signal,
              n => stage(title + (source === mode ? "" : " · " + source) + " · " + n.toLocaleString() + " 字符"),
              name => { source = name; }, selected,
            );
          } catch (error) {
            signal.throwIfAborted();
            const message = String((error as Error).message);
            if (selected === "deepseek" || pass >= lastPass || !/服务中断|超出输出长度|没有收到应用代码|terminated|network error|Unexpected end of JSON/i.test(message))
              throw error;
            repair = ("上次输出中断，请精简为更短的完整组件，避免重复代码，保留全部原始要求。 " + repair).slice(0, 600);
            continue;
          }
        }
        signal.throwIfAborted();
        stage("检查语法与变量引用");
        try {
          if (!code.trim() || code.length > 80000) throw Error("请返回完整且小于 8 万字符的单文件组件。");
          if (ai) checkStorage(goal, code);
          evidence = await inspect(code, id, signal, goal, actions, validator.current && ai, stage);
          evidence.repairs = count;
          if (ai) {
            summary = (source === "GLM-4-Flash-250414" ? "主模型繁忙，已切换备用模型。" : "") +
              (count ? "经过 " + count + " 次修复，" : "") +
              (evidence.checks.length ? "已通过下列检查。" : "已通过代码与启动检查，请在预览中试用。");
          }
          break;
        } catch (e) {
          signal.throwIfAborted();
          if (e instanceof ValidatorUnavailable) throw e;
          const why = String((e as Error).message).replace(/(?:请在组件函数内调用 Hook。|Minified React error #321)[^\n]*/,
            "React Hook 使用位置错误，useState、useEffect、ForgeKit.useKeys 等只能在组件最外层调用，不能放入回调或另一个 useEffect 中。");
          if (pass === lastPass) throw Error((ai ? maxRepairs + " 次修复后仍未通过，" +
            (p ? "已保留原版本。" : "未保存失败版本。") : "") + why.split("\n")[0].slice(0, 300));
          // Repeating a rejected candidate verbatim can consume every attempt.
          // On recurrence restart from the previous accepted version, or the
          // original requirement for a new app, and keep the diagnostic.
          const repeated = rejected.has(code);
          rejected.add(code);
          if (repeated) code = "";
          repair = (repeated ? "上一轮重复了相同错误。请换用更简单的实现重新完成，不能重复原方案。 " : "") +
            ("第 " + (count + 1) + " 次修复，检查失败\n" + why.slice(0, 390) +
            (initial ? "\n同时修复首次故障 " + initial.slice(0, 160) : "")).slice(0, 600);
        }
      }
      signal.throwIfAborted();
      const at = new Date().getTime();
      const versions = [
        ...(p?.versions || []),
        { request, source, summary, code, at, evidence },
      ];
      const project = {
        id,
        name,
        updated: at,
        kind,
        versions,
        current: versions.length - 1,
      };
      await commit(project);
      edit(null);
      if (!p) {
        history.pushState(null, "", location.pathname + "#" + id);
        setActive(id);
      }
      input("");
      setTab("preview");
      if (window.innerWidth <= 760) collapse(true);
      report("");
      reload((n) => n + 1);
    } catch (e) {
      if (signal.aborted) {
        if (signal.reason !== "use-template") msg("已停止生成");
      } else fail(e instanceof ValidatorUnavailable ? e : (e as Error).message || "生成失败，请重试");
    } finally {
      stage("");
      pending("");
      cancel.current = null;
      // Start only after the cancelled model stream has unwound.
      if (signal.reason === "use-template" && alternative) void run(alternative.id);
    }
  }
  function fillPrompt(prompt: string) {
    input(prompt);
    fail("");
    const field = textarea.current;
    field?.focus({ preventScroll: true });
    requestAnimationFrame(() => {
      if (field?.value === prompt && document.activeElement === field) {
        field.setSelectionRange(prompt.length, prompt.length);
      }
    });
  }
  async function restore(i: number) {
    if (!p || working) return;
    await commit({ ...p, current: i, updated: new Date().getTime() });
    edit(null);
    setTab("preview");
    reload((n) => n + 1);
    report("");
    fail("");
    dialog(null);
    if (window.innerWidth <= 760) collapse(true);
    msg("已恢复到 V" + (i + 1) + "，业务数据已保留");
  }
  function switchTab(t: "preview" | "code") {
    setTab(t);
    fail("");
  }
  function settings() {
    dialog("settings");
  }
  function chooseModel(next: Provider) {
    prefer(next);
    try { localStorage.setItem(preferenceKey, next); } catch { /* Session only. */ }
    setOffline(false);
    fail("");
    dialog(null);
  }
  const offerExample = !p && !working && text === "";
  const composer = (
    <div className={"composer " + (p ? "compact" : "")}>
      <div className="promptField">
        <textarea
          ref={textarea}
          aria-label={p ? "修改需求" : "应用需求"}
          aria-describedby={offerExample ? "promptExample" : undefined}
          value={text}
          maxLength={2400}
          onChange={(e) => {
            input(e.target.value);
            fail("");
          }}
          disabled={working}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
            if (
              offerExample && e.key === "Tab" && !e.shiftKey &&
              !e.altKey && !e.metaKey && !e.ctrlKey
            ) {
              e.preventDefault();
              fillPrompt(EXAMPLE_PROMPT);
            } else if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              run();
            }
          }}
          placeholder={p ? "继续描述修改需求…" : "描述你想创建的应用"}
        />
        {offerExample && (
          <div className="exampleHint" id="promptExample">
            <span>描述你想创建的应用，比如</span>
            <button type="button" onClick={() => fillPrompt(EXAMPLE_PROMPT)}>
              「{EXAMPLE_PROMPT}」
              <span className="fillHint"><kbd>Tab</kbd>填入</span>
            </button>
          </div>
        )}
      </div>
      <div className="composeBar">
        <div className="chooseModel">
          <button
            className="modelBtn"
            onClick={settings}
            disabled={working}
            title="选择生成方式"
          >
            {provider ? <Cpu /> : <LayoutGrid />}
            {mode}
            <ChevronDown size={14} />
          </button>
          {localMode && !p && (
            <button disabled={working} className="connect" onClick={settings}>
              {available?.deepseek ? "选择模型" : (hasGLM ? "切换到 " : "连接 ") + MODEL}
            </button>
          )}
        </div>
        <div className="actions">
          {!p && !working && text && (
            <kbd>
              Enter <CornerDownLeft size={12} />
            </kbd>
          )}
          {working ? (
            <button className="primary" onClick={() => cancel.current?.abort()}>
              <Square size={14} fill="currentColor" />
              停止
            </button>
          ) : (
            <button
              className="primary"
              onClick={() => run()}
              aria-label={p ? "发送修改" : "生成应用"}
            >
              {p ? (
                <Send size={18} />
              ) : (
                <>
                  <Sparkles size={18} />
                  生成应用
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
  const templateChoice = alternative && (!working || status === slowMessage) ? (
    <button
      type="button"
      style={{ textDecoration: "underline", fontWeight: 600, marginLeft: 4 }}
      onClick={() => {
        if (cancel.current) cancel.current.abort("use-template");
        else void run(alternative.id);
      }}
    >
      改用本地{alternative.label}模板
    </button>
  ) : null;
  const warning = failure ? (
    <div role="alert" className="warning">
      <CircleAlert size={17} />
      <span>{failure instanceof ValidatorUnavailable ? failure.message : failure}
        {!(failure instanceof ValidatorUnavailable) && deepseek && hasGLM && (
          <button className="switchModel" onClick={() => chooseModel("glm")}>切换到 GLM</button>
        )}
        {!(failure instanceof ValidatorUnavailable) && templateChoice}
      </span>
      <button aria-label="关闭提示" onClick={() => fail("")}>
        <X size={16} />
      </button>
    </div>
  ) : null;
  const collection = (
    <div className="cards">
      {all
        .filter((x) => x.name.toLowerCase().includes(filter.toLowerCase()))
        .map((x) => (
          <div key={x.id} className="projectCard">
            <button className="demo" onClick={() => go(x.id)}>
              <Cover kind={x.kind} />
              <div className="caption">
                <b>{x.name}</b>
                <span>
                  V{x.current + 1} · {format(x.updated)}
                </span>
              </div>
            </button>
            <button
              title="删除项目"
              className="remove"
              onClick={() => {
                target(x.id);
                dialog("delete");
              }}
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))}
      {!all.length && (
        <div className="empty">
          <FolderClosed size={30} />
          <b>还没有项目</b>
          <span>创建应用或试用模板后，项目会自动保存在此浏览器中。</span>
          <button className="primary" onClick={() => go()}>
            创建应用
          </button>
        </div>
      )}
      {all.length > 0 &&
        !all.some((x) =>
          x.name.toLowerCase().includes(filter.toLowerCase()),
        ) && <p>没有找到匹配的项目</p>}
    </div>
  );
  const brand = (
    <button
      aria-label="Forge AI"
      className="brand"
      onClick={() => go()}
      title="返回首页"
    >
      <Mark />
      Forge<span>AI</span>
    </button>
  );
  const log = working ? (
    <div className="loading" role="status">
      <LoaderCircle className="spin" size={18} />
      <span>{status}{templateChoice}</span>
    </div>
  ) : null;
  return (
    <>
      {!p ? (
        <div className="home">
          <header className="nav">
            {brand}
            <div className="navtools">
              <button
                className="navItem"
                onClick={() => dialog("projects")}
                disabled={working}
              >
                <FolderClosed size={18} />
                我的项目
              </button>
              <i />
              <button
                className="icon"
                title="使用帮助"
                onClick={() => dialog("help")}
              >
                <CircleHelp />
              </button>
              <button
                className="avatar"
                onClick={settings}
                title="模型与设置"
                aria-label="模型与设置"
              >
                <Settings size={19} />
              </button>
            </div>
          </header>
          <main className="homeMain">
            <div className="sky">
              <Waves />
            </div>
            <section className="hero">
              <h1>
                今天想创造什么<span>？</span>
                <Stars />
              </h1>
              <p>描述你的想法，让 Forge AI 生成可交互的网页应用</p>
              <div className="inputWrap">
                {composer}
                {log}
                {warning}
              </div>
              <div className="chips">
                {chips.map((i) => {
                  const Icon = icons[i];
                  return (
                    <button
                      key={i}
                      disabled={working}
                      onClick={() => fillPrompt(demos[i].prompt)}
                    >
                      <Icon />
                      {demos[i].label}
                    </button>
                  );
                })}
              </div>
            </section>
            <section className="showcase">
              <div className="sectionBar">
                <div className="tabs">
                  <button
                    className={!mine ? "selected" : ""}
                    onClick={() => showMine(false)}
                  >
                    精选模板
                  </button>
                  <button
                    className={mine ? "selected" : ""}
                    onClick={() => showMine(true)}
                  >
                    最近项目{all.length > 0 && <span>{all.length}</span>}
                  </button>
                </div>
                {mine ? (
                  <button className="subtle" onClick={() => dialog("projects")}>
                    全部项目
                    <ChevronRight size={16} />
                  </button>
                ) : (
                  <button className="subtle" onClick={() => moreDemos(!more)}>
                    {more ? "收起模板" : "查看全部"}
                    <ChevronRight className={more ? "rotated" : ""} size={16} />
                  </button>
                )}
              </div>
              {mine ? (
                collection
              ) : (
                <Gallery all={more} open={(id) => run(id)} />
              )}
            </section>
          </main>
        </div>
      ) : (
        <div
          className={
            "workspace " +
            (fullscreen ? "full " : "") +
            (hide ? "hideChat" : "")
          }
        >
          <header className="nav studio">
            <div className="navtools">
              {brand}
              <span className="slash">/</span>
              <button
                className="projectName"
                onClick={() => dialog("projects")}
                disabled={working}
              >
                {p.name}
                <ChevronDown size={16} />
              </button>
            </div>
            <div className="navtools">
              <button className="navItem" title="新建应用" onClick={() => go()}>
                <Plus />
                <span>新建</span>
              </button>
              <button
                className="navItem"
                title="历史版本"
                disabled={working}
                onClick={() => dialog("history")}
              >
                <History />
                <span>版本</span>
              </button>
              <button
                className="primary"
                onClick={() => dialog("export")}
                title="导出应用"
              >
                <Download size={16} />
                <span>导出</span>
              </button>
            </div>
          </header>
          <div className="mobileTabs">
            <button
              className={!hide ? "current" : ""}
              onClick={() => collapse(false)}
            >
              对话
            </button>
            <button
              className={hide ? "current" : ""}
              onClick={() => collapse(true)}
            >
              应用
            </button>
          </div>
          <main className="workBody">
            <aside className="chat">
              <div className="thread" ref={chat}>
                {p.versions.map((item, i) => (
                  <section key={item.at}>
                    <p className="userMsg">{item.request}</p>
                    <div className="agent">
                      <Mark />
                      <b>Forge AI</b>
                      <small>{item.source}</small>
                    </div>
                    <p>{item.summary}</p>
                    {item.evidence && (
                      <details className="checks">
                        <summary>验证记录 · {2 + item.evidence.checks.length + Number(item.evidence.server === "passed")} 项</summary>
                        <ul>
                          <li>语法与变量引用</li>
                          {item.evidence.server === "passed" && <li>服务端隔离试运行</li>}
                          <li>浏览器启动与样式</li>
                          {item.evidence.checks.map((check, n) => <li key={n}>{check}</li>)}
                        </ul>
                        {item.evidence.server === "skipped" && <small>本次服务端试运行未覆盖，已在浏览器检查。</small>}
                        <small>操作使用临时数据，仅覆盖列出的项目。</small>
                      </details>
                    )}
                    <button
                      disabled={working}
                      className={
                        "version " + (i === p.current ? "current" : "")
                      }
                      onClick={() => restore(i)}
                    >
                      <FileCode2 size={17} />
                      App.jsx · V{i + 1}
                      {i === p.current ? (
                        <span>
                          <Check size={14} />
                          当前版本
                        </span>
                      ) : (
                        <span>恢复</span>
                      )}
                    </button>
                  </section>
                ))}
                {working && <p className="userMsg">{waiting}</p>}
                {log}
              </div>
              <div className="bottom">
                {warning}
                {!working && !failure && localMode && (
                  <div className="suggests">
                    {[
                      p.kind === "timer" ? "改为 45 分钟" : "换成紫色主题",
                      "标题改为「我的空间」",
                    ].map((s) => (
                      <button
                        key={s}
                        onClick={() => {
                          input(s);
                          textarea.current?.focus();
                        }}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                )}
                {composer}
                <div className="saved">
                  <CheckCircle2 size={13} />
                  自动保存至本浏览器
                </div>
              </div>
            </aside>
            <section className="workPane">
              <div className="toolbar">
                <div className="navtools">
                  <button
                    className="icon toggle"
                    title="切换对话"
                    onClick={() => collapse(!hide)}
                  >
                    <PanelLeft />
                  </button>
                  <div className="segmented">
                    {(["preview", "code"] as const).map((t) => (
                      <button
                        key={t}
                        className={t === tab ? "current" : ""}
                        onClick={() => switchTab(t)}
                      >
                        {t === "preview" ? (
                          <>
                            <Eye />
                            预览
                          </>
                        ) : (
                          <>
                            <Code2 />
                            代码
                          </>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="navtools">
                  {tab === "preview" ? (
                    <>
                      <button
                        className={"icon " + (!mobile ? "active" : "")}
                        title="桌面预览"
                        onClick={() => phone(false)}
                      >
                        <Monitor />
                      </button>
                      <button
                        className={"icon " + (mobile ? "active" : "")}
                        title="手机预览"
                        onClick={() => phone(true)}
                      >
                        <Smartphone />
                      </button>
                      <i />
                      <button
                        className="icon"
                        title="刷新预览"
                        onClick={() => {
                          report("");
                          reload((n) => n + 1);
                        }}
                      >
                        <RefreshCw />
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        className="icon"
                        title="复制代码"
                        onClick={() =>
                          navigator.clipboard.writeText(draft).then(
                            () => msg("已复制代码"),
                            () => msg("请选中代码后手动复制"),
                          )
                        }
                      >
                        <Copy />
                      </button>
                      <button
                        className="primary"
                        disabled={working || draft === v?.code}
                        onClick={() => run("", true)}
                      >
                        应用修改
                      </button>
                    </>
                  )}
                  <button
                    className="icon"
                    title={fullscreen ? "退出全屏" : "全屏预览"}
                    onClick={() => expand(!fullscreen)}
                  >
                    {fullscreen ? <Minimize2 /> : <Maximize2 />}
                  </button>
                </div>
              </div>
              {failure && (hide || fullscreen || tab === "code") && warning}
              {runtime && provider && (
                <button
                  className="repair"
                  disabled={working}
                  onClick={() => run("", false, true)}
                >
                  修复运行错误
                </button>
              )}
              <div
                className={"canvas " + (mobile ? "phone" : "")}
                hidden={tab !== "preview"}
              >
                <div className="frame">
                  <Preview
                    key={p.id + ":" + nonce + ":" + p.current}
                    p={p}
                    onError={(error, actions) => { replay.current = actions; report(error); }}
                    notice={msg}
                  />
                </div>
              </div>
              {tab === "code" && (
                <div className="code">
                  <div>
                    App.jsx {draft !== v?.code && <span> · 尚未应用</span>}
                  </div>
                  <textarea
                    aria-label="源代码"
                    spellCheck={false}
                    value={draft}
                    onChange={(e) => edit(e.target.value)}
                  />
                </div>
              )}
            </section>
          </main>
        </div>
      )}
      {modal && (
        <div
          className="overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) dialog(null);
          }}
        >
          <section role="dialog" aria-modal="true" className={"modal " + modal}>
            <div className="sectionBar">
              <h2>
                {
                  {
                    projects: "我的项目",
                    history: "版本历史",
                    settings: "生成方式",
                    help: "使用帮助",
                    export: "导出应用",
                    delete: "删除项目",
                  }[modal]
                }
              </h2>
              <button
                className="icon"
                aria-label="关闭"
                onClick={() => dialog(null)}
              >
                <X />
              </button>
            </div>
            {modal === "projects" && (
              <>
                <input
                  value={filter}
                  placeholder="搜索项目"
                  onChange={(e) => search(e.target.value)}
                />
                {collection}
              </>
            )}
            {modal === "delete" && (
              <>
                <p>
                  确定删除「{all.find((x) => x.id === removeId)?.name}
                  」吗？这个浏览器中的版本和应用数据将一并删除。
                </p>
                <div className="end">
                  <button onClick={() => dialog("projects")}>取消</button>
                  <button
                    className="danger"
                    onClick={async () => {
                      await remove(removeId);
                      setAll((a) => a.filter((x) => x.id !== removeId));
                      if (removeId === p?.id) go();
                      else dialog("projects");
                      msg("项目已删除");
                    }}
                  >
                    删除项目
                  </button>
                </div>
              </>
            )}
            {modal === "history" && p && (
              <>
                <p>恢复版本只更换代码，保留当前业务数据。</p>
                {p.versions
                  .map((item, i) => (
                    <button
                      key={item.at}
                      className="hist"
                      onClick={() => restore(i)}
                    >
                      <b>V{i + 1}</b>
                      <div>
                        {item.request}
                        <small>
                          {format(item.at)} · {item.source}
                        </small>
                      </div>
                      {i === p.current ? <Check /> : <RotateCcw />}
                    </button>
                  ))
                  .reverse()}
              </>
            )}
            {modal === "settings" && (
              <>
                {available?.deepseek && (
                  <button className={"option " + (deepseek ? "chosen" : "")}
                    onClick={() => chooseModel("deepseek")}>
                    <Cpu />
                    <div>
                      <b>{DEEPSEEK}</b> <span className="defaultModel">默认</span>
                      <p>通过 370.ai 生成应用。使用本站额度，生成后最多自动修复一次。</p>
                    </div>
                    {deepseek && <Check />}
                  </button>
                )}
                <button
                  className={"option " + (glm ? "chosen" : "")}
                  onClick={() => {
                    if (hasGLM) chooseModel("glm");
                    else document.getElementById("key")?.focus();
                  }}
                >
                  <Cpu />
                  <div>
                    <b>{MODEL}</b>
                    <p>限流或繁忙时自动切换到免费的 GLM-4-Flash-250414。</p>
                    <p>
                      {available?.glm
                        ? "已配置服务器密钥"
                        : secret
                          ? "本次会话已配置密钥"
                          : "连接智谱 API 后，可自由描述应用和修改功能。"}
                    </p>
                  </div>
                  {glm && <Check />}
                </button>
                <button className={"option " + (localMode ? "chosen" : "")}
                  onClick={() => { setOffline(true); dialog(null); fail(""); }}>
                  <LayoutGrid />
                  <div>
                    <b>本地模板</b>
                    <p>免密钥体验五种应用，可改标题、配色和计时长度。使用规则匹配，不调用 AI。</p>
                  </div>
                  {localMode && <Check />}
                </button>
                {!available?.glm && (
                  <>
                    <p>
                      临时密钥只在当前页面内存中使用，生成时由本站服务端转发给智谱，刷新后清除。请勿在应用需求中填写密钥。
                    </p>
                    <input
                      id="key"
                      type="password"
                      autoComplete="off"
                      placeholder="智谱 API Key"
                      aria-label="智谱 API Key"
                      value={entry}
                      onChange={(e) => setEntry(e.target.value.trim())}
                    />
                    <div className="end">
                      <a
                        href="https://open.bigmodel.cn/usercenter/proj-mgmt/apikeys"
                        rel="noopener noreferrer"
                        target="_blank"
                      >
                        获取密钥
                      </a>
                      {secret && (
                        <button
                          onClick={() => {
                            setSecret("");
                            dialog(null);
                          }}
                        >
                          清除
                        </button>
                      )}
                      <button
                        disabled={!entry || working}
                        className="primary"
                        onClick={() => {
                          setSecret(entry);
                          chooseModel("glm");
                          msg("已选择 GLM，首次生成时验证密钥");
                        }}
                      >
                        使用 GLM
                      </button>
                    </div>
                  </>
                )}
              </>
            )}
            {modal === "help" && (
              <>
                <b>新建与修改</b>
                <p>
                  首页输入框为空时，按 Tab 或点击示例即可填入。按 Enter 生成，
                  Shift + Enter 换行。点击精选模板可直接打开应用，在工作台继续对话或编辑 App.jsx。
                </p>
                <b>生成方式</b>
                <p>
                  本地模板支持记账、任务清单、番茄时钟、摄影集和习惯打卡。
                  {available?.deepseek && "默认使用 DeepSeek，经 370.ai 接入。点输入框左下角可切换模型。"}
                  GLM 由智谱提供。生成时会向所选服务发送需求、当前代码与必要的报错。
                </p>
                <b>保存与导出</b>
                <p>
                  项目、版本和应用记录保存在当前浏览器中。清除网站数据后无法恢复。可导出包含当前数据的独立
                  HTML 应用。
                </p>
                <button className="primary" onClick={settings}>
                  设置生成方式
                </button>
              </>
            )}
            {modal === "export" && p && (
              <>
                <p>
                  导出 V{p.current + 1} 和当前应用数据。HTML 可离线打开。工程 ZIP 包含可编辑的 React 源码和启动说明，需安装 Node.js 和 npm 依赖。
                </p>
                <p>两种格式都包含应用记录。分享前请检查个人数据，只运行可信代码。
                </p>
                <div className="end exportActions">
                  <button onClick={() => downloadProject(p).then(() => dialog(null), () => msg("工程导出失败，请重试"))}>
                    <FileCode2 size={16} />下载工程 ZIP
                  </button>
                  <button
                    className="primary"
                    onClick={() =>
                      downloadApp(p).then(
                        () => dialog(null),
                        () => msg("导出失败，请重试"),
                      )
                    }
                  >
                    <Download size={16} />
                    下载 HTML
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </>
  );
}
