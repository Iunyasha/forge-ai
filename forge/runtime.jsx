// Bundled locally. Only ever executed in the sandbox or the standalone export.
import React from "react";
import { probeAddAction, probeActions, traceActions } from "./probe";
import { createRoot } from "react-dom/client";
import { compile } from "tailwindcss";
import tailwind from "tailwindcss/index.css" with { type: "text" };
import {
  Plus,
  X,
  Trash2,
  Check,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  ArrowUp,
  ArrowDown,
  RotateCw,
  RefreshCw,
  Edit,
  Trash,
  Save,
  Undo,
  CheckCircle,
  ChevronLeft,
  Clock,
  Play,
  Pause,
  RotateCcw,
  Sun,
  Moon,
  Menu,
  Search,
  Settings,
  Pencil,
  BarChart3,
  Calendar,
  Heart,
  Star,
  Wallet,
  CheckCircle2,
  Circle,
  ArrowUpRight,
  TrendingUp,
  List,
  LayoutGrid,
  Timer,
  Bell,
  BookOpen,
  Image,
  ArrowLeft,
  Download,
  ArrowRight,
  Minus,
  Home,
  Music,
  Camera,
  ShoppingCart,
} from "lucide-react";
const Icons = {
  Plus,
  X,
  Trash2,
  Check,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  ArrowUp,
  ArrowDown,
  RotateCw,
  RefreshCw,
  Edit,
  Trash,
  Save,
  Undo,
  CheckCircle,
  ChevronLeft,
  Clock,
  Play,
  Pause,
  RotateCcw,
  Sun,
  Moon,
  Menu,
  Search,
  Settings,
  Pencil,
  BarChart3,
  Calendar,
  Heart,
  Star,
  Wallet,
  CheckCircle2,
  Circle,
  ArrowUpRight,
  TrendingUp,
  List,
  LayoutGrid,
  Timer,
  Bell,
  BookOpen,
  Image,
  ArrowLeft,
  Download,
  ArrowRight,
  Minus,
  Home,
  Music,
  Camera,
  ShoppingCart,
};
const { uid, data, standalone, inspecting, assets, project, plan } = window.__config;
delete window.__config;
let values = data;
if (standalone)
  try {
    values = JSON.parse(localStorage.getItem(project)) || data;
  } catch {}
const send = (type, args = {}) => {
  if (!standalone) parent.postMessage({ uid, type, ...args }, "*");
};
const trace = [];
let step = "";
if (!standalone && !inspecting) traceActions(document.getElementById("root"), trace);
const report = (e) => {
  const message = String(e?.message || e || "运行异常").slice(0, 500);
  const stack = String(e?.stack || "").split("\n").slice(1, 4)
    .map(line => line.replace(/(?:https?|blob|data):[^ )]+/g, "<preview>").slice(0, 115)).join("\n");
  send("error", { message: (step ? step + " · " : "") + message, stack, trace });
  if (standalone) document.body.textContent = message;
};
window.addEventListener("error", (e) => report(e.error || e.message));
window.addEventListener("unhandledrejection", (e) => report(e.reason));
function useStoredState(key, initial) {
  const [state, setState] = React.useState(() =>
    Object.hasOwn(values, key)
      ? values[key]
      : typeof initial === "function"
        ? initial()
        : initial,
  );
  React.useEffect(() => {
    values = { ...values, [key]: state };
    if (standalone) {
      try {
        localStorage.setItem(project, JSON.stringify(values));
      } catch {}
    } else if (!inspecting) send("save", { values });
  }, [key, state]);
  return [state, setState];
}
class Guard extends React.Component {
  state = { bad: false };
  static getDerivedStateFromError() {
    return { bad: true };
  }
  componentDidCatch(e) {
    report(e);
  }
  render() {
    return this.state.bad ? null : this.props.children;
  }
}
function Mounted() {
  React.useEffect(() => {
    const root = document.getElementById("root");
    if (inspecting) send("mounted");
    const styles = watchUtilities(root);
    const t = setTimeout(async () => {
      try {
        await styles.ready();
        if (!root?.childElementCount) return report("没有渲染出可见内容");
        const unstyled = root.querySelectorAll("[class]").length >= 3 &&
          !root.querySelector("[style]") &&
          !Array.from(document.styleSheets).some(
            sheet => sheet.ownerNode?.id !== "forge-base" && sheet.cssRules.length,
          );
        if (inspecting && !unstyled) {
          send("checking");
          await probeAddAction(root);
        }
        const checks = inspecting && plan && !unstyled
          ? await probeActions(root, plan, action => { step = action; send("progress"); }) : [];
        send("ready", { unstyled, checks });
      } catch (error) {
        report(error);
      }
    }, 120);
    return () => { clearTimeout(t); styles.stop(); };
  }, []);
  return null;
}

// Compile only classes present in this isolated document. The compiler and
// theme are bundled into the export too. Never load a CDN or run user CSS
// directives in the host workbench.
function watchUtilities(root) {
  const seen = new Set();
  const sheet = document.createElement("style");
  const utility = /(?:^|:)(?:flex|grid|inline-flex|inline-grid|(?:p[trblxy]?|m[trblxy]?|gap|space-[xy]|w|h|min-[wh]|max-[wh]|bg|text|font|items|justify|grid-cols|rounded|shadow|ring|border|from|to|leading|tracking)-[^\s]+)$/;
  let compiler, active = true, current = Promise.resolve();
  const update = (nodes) => {
    const next = [];
    function collect(el) {
      for (const token of el.classList) {
        if (token.length > 256 || seen.has(token) || seen.size >= 2048) continue;
        seen.add(token);
        next.push(token);
      }
    }
    for (const node of nodes) {
      if (node.nodeType !== 1) continue;
      collect(node);
      node.querySelectorAll("[class]").forEach(collect);
    }
    if (!next.length) return;
    if (!compiler) {
      if (!next.some(token => utility.test(token))) return;
      compiler = compile(tailwind + "\n@custom-variant dark (&:where(.dark, .dark *));");
      next.splice(0, next.length, ...seen);
    }
    current = current.then(async () => {
      if (!active) return;
      const css = (await compiler).build(next);
      if (!active) return;
      if (!sheet.isConnected) document.head.append(sheet);
      sheet.textContent = css;
    });
    current.catch(report);
  };
  const observer = new MutationObserver(changes => {
    const nodes = new Set();
    for (const mutation of changes) {
      if (mutation.type === "attributes") nodes.add(mutation.target);
      else for (const node of mutation.addedNodes) nodes.add(node);
    }
    update(nodes);
  });
  observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
  update([root]);
  return { ready: () => current, stop() { active = false; observer.disconnect(); sheet.remove(); } };
}
Object.assign(window, {
  React,
  Icons,
  assets,
  useStoredState,
  useState: React.useState,
  useEffect: React.useEffect,
  useRef: React.useRef,
  useMemo: React.useMemo,
  useCallback: React.useCallback,
  __mount(renderModule) {
    const exports = {};
    renderModule(exports, (name) => {
      if (name === "react") return React;
      if (name === "lucide-react") return Icons;
      throw Error("不支持的依赖 " + name);
    });
    if (!exports.default) throw Error("请用 export default 导出 React 组件。");
    const App = exports.default;
    createRoot(document.getElementById("root")).render(
      <Guard>
        <App />
        <Mounted />
      </Guard>,
    );
  },
});
