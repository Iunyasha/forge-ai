import { kitSource } from "./kit.js";
import { strToU8, zipSync, type Zippable } from "fflate";
import type { Project } from "./store";

const manifest = {
  name: "react-app",
  private: true,
  version: "0.1.0",
  type: "module",
  engines: { node: ">=22.13.0" },
  scripts: { dev: "vite", build: "vite build --base=./", preview: "vite preview" },
  dependencies: {
    "lucide-react": "1.31.0",
    react: "19.2.6",
    "react-dom": "19.2.6",
    tailwindcss: "4.2.1",
  },
  devDependencies: { vite: "8.0.13" },
};

const html = `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws://localhost:* ws://127.0.0.1:*; base-uri 'none'; form-action 'none'" />
    <link rel="icon" href="data:," />
    <title>React App</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>
`;

const reset = `@layer forge-reset {
  * { box-sizing: border-box }
  body { margin: 0; font-family: Inter,-apple-system,BlinkMacSystemFont,"PingFang SC",Arial,sans-serif; color: #192038 }
  button, input, textarea, select { font: inherit; color: inherit }
  button { cursor: pointer; background: none; border: none }
  button:active { transform: scale(.98) }
  button:hover { filter: brightness(.95) }
  input, select { min-width: 0 }
  #root { min-height: 100vh }
}
#root .grid.aspect-square:has(> .aspect-square){width:min(86vw,52vh,400px);min-width:0;max-width:100%;margin-inline:auto}
`;

// Named imports keep the rest of the Lucide catalog out of production builds.
const icons = `Plus, X, Trash2, Check, ChevronRight, ChevronLeft, ChevronUp, ChevronDown, ArrowUp, ArrowDown, RotateCw, RefreshCw, Edit, Trash, Save, Undo, CheckCircle, Clock, Play, Pause,
  RotateCcw, Sun, Moon, Menu, Search, Settings, Pencil, BarChart3, Calendar, Heart,
  Star, Wallet, CheckCircle2, Circle, ArrowUpRight, TrendingUp, List, LayoutGrid,
  Timer, Bell, BookOpen, Image, ArrowLeft, Download, ArrowRight, Minus, Home,
  Music, Camera, ShoppingCart`;

function runtime(images: string[]) {
  const imports = images.map((name, i) => `import photo${i} from "./assets/${name}";`);
  return `import React from "react";
import {
  ${icons}
} from "lucide-react";
import { name, storageKey } from "./project.json";
import data from "./data.json";
${imports.join("\n")}

document.title = name;
let values = data;
try {
  values = JSON.parse(localStorage.getItem(storageKey)) || data;
} catch {}

// 在同一个浏览器和站点中，后续修改优先于导出时的初始数据。
export function useStoredState(key, initial) {
  const [state, setState] = React.useState(() =>
    Object.hasOwn(values, key) ? values[key] :
      typeof initial === "function" ? initial() : initial,
  );
  React.useEffect(() => {
    values = { ...values, [key]: state };
    try {
      localStorage.setItem(storageKey, JSON.stringify(values));
    } catch {
      console.warn("浏览器无法保存应用数据");
    }
  }, [key, state]);
  return [state, setState];
}

${kitSource}
const Icons = {
  ${icons}
};
const { useState, useEffect, useRef, useMemo, useCallback } = React;
const assets = [${images.map((_, i) => "photo" + i).join(", ")}];
Object.assign(window, {
  React, Icons, assets, ForgeKit, useStoredState, useState, useEffect, useRef, useMemo, useCallback,
});
`;
}

// Match the preview's opt-in heuristic, including classes added after a click.
// Vite's ?raw keeps the theme local without applying preflight to plain CSS apps.
const utilities = String.raw`async function loadCompiler() {
  const [{ compile }, { default: theme }] = await Promise.all([
    import("tailwindcss"),
    import("tailwindcss/index.css?raw"),
  ]);
  return compile(theme + "\n@custom-variant dark (&:where(.dark, .dark *));");
}

export function watchUtilities(root) {
  const seen = new Set();
  const sheet = document.createElement("style");
  const utility = /(?:^|:)(?:flex|grid|inline-flex|inline-grid|(?:p[trblxy]?|m[trblxy]?|gap|space-[xy]|w|h|min-[wh]|max-[wh]|bg|text|font|items|justify|grid-cols|rounded|shadow|ring|border|from|to|leading|tracking)-[^\s]+)$/;
  let compiler;
  const update = async (nodes) => {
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
      compiler = loadCompiler();
      next.splice(0, next.length, ...seen);
    }
    const css = (await compiler).build(next);
    if (!sheet.isConnected) document.head.append(sheet);
    sheet.textContent = css;
  };
  new MutationObserver(changes => {
    const nodes = new Set();
    for (const change of changes) {
      if (change.type === "attributes") nodes.add(change.target);
      else for (const node of change.addedNodes) nodes.add(node);
    }
    update(nodes);
  }).observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
  update([root]);
}
`;

const main = `import "./base.css";
import "./runtime.js";
import React from "react";
import { createRoot } from "react-dom/client";
import { watchUtilities } from "./utilities.js";
import App from "./App.tsx";

const root = document.getElementById("root");
watchUtilities(root);
createRoot(root).render(<App />);
`;

const readme = `# React 应用

这是导出时选中的应用版本。运行前请检查源码。应用在浏览器中独立运行，无需模型密钥或后端服务。

## 本地开发

使用 Node.js 22.13 或更高版本。在解压后的目录中运行以下命令，首次安装依赖通常需要联网。

~~~sh
npm install
npm run dev
~~~

打开终端打印的本地地址。修改 src/App.tsx 即可继续开发，支持 JSX 和 TSX。Vite 负责转译，不做类型检查。
src/main.jsx 是入口。src/runtime.js 提供 React、常用 Hook、Icons 和 assets 等全局变量。
src/base.css 和 src/utilities.js 提供基础样式和本地 Tailwind 4 样式编译。

## 构建和预览

~~~sh
npm run build
npm run preview
~~~

构建产物位于 dist/，用静态 HTTP 服务打开。应用运行时不依赖 CDN。

## 数据和隐私

src/data.json 包含导出时的应用记录。发布或分享前请检查其中的数据和源码，必要时将该文件改成 {} 并重新构建。
使用 useStoredState 保存的后续修改只写入当前浏览器的 localStorage，不会同步回工作台。
如需恢复初始数据，删除当前站点中 src/project.json 的 storageKey 对应的存储项后再刷新页面。
`;

const json = (value: unknown) => strToU8(JSON.stringify(value, null, 2) + "\n");

export async function projectArchive(p: Project, data: Record<string, unknown>) {
  const code = p.versions[p.current].code;
  const images = code.includes("assets[") || code.includes("assets.")
    ? ["alpine.jpg", "lake.jpg", "peak.jpg"]
    : [];
  // Keep paths, package scripts and HTML independent of all project input.
  const files: Zippable = {
    "package.json": json(manifest),
    "index.html": strToU8(html),
    "README.md": strToU8(readme),
    ".gitignore": strToU8("node_modules/\ndist/\n.env*\n"),
    "src/main.jsx": strToU8(main),
    "src/App.tsx": strToU8(code),
    "src/base.css": strToU8(reset),
    "src/runtime.js": strToU8(runtime(images)),
    "src/utilities.js": strToU8(utilities),
    "src/project.json": json({ name: p.name, storageKey: "forge-" + p.id }),
    "src/data.json": json(data),
  };
  await Promise.all(images.map(async name => {
    const res = await fetch("/" + name);
    if (!res.ok) throw Error("无法载入图片资源，请重试");
    files["src/assets/" + name] = [new Uint8Array(await res.arrayBuffer()), { level: 0 }];
  }));
  return zipSync(files).slice();
}
