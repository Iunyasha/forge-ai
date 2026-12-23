// Bundled locally. Only ever executed in the sandbox or the standalone export.
import React from "react";
import { createRoot } from "react-dom/client";
import {
  Plus,
  X,
  Trash2,
  Check,
  ChevronRight,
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
const { uid, data, standalone, assets, project } = window.__config;
delete window.__config;
let values = data;
if (standalone)
  try {
    values = JSON.parse(localStorage.getItem(project)) || data;
  } catch {}
const send = (type, args = {}) => {
  if (!standalone) parent.postMessage({ uid, type, ...args }, "*");
};
const report = (e) => {
  const message = String(e?.message || e || "运行异常").slice(0, 500);
  send("error", { message });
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
    } else send("save", { values });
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
    const t = setTimeout(() => {
      if (!document.getElementById("root")?.childElementCount)
        report("没有渲染出可见内容");
      else send("ready");
    }, 120);
    return () => clearTimeout(t);
  }, []);
  return null;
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
