// Run from the repository root. This bundle has no registry dependencies at startup.
import { build } from "esbuild";
import { copyFile, mkdir, writeFile } from "node:fs/promises";
const out = "dist/portable";
await mkdir(out + "/public", { recursive: true });
const browser = {
  bundle: true, minify: true, platform: "browser", target: "es2020",
  jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' },
};
await Promise.all([
  build({ ...browser, stdin: {
    contents: 'import { createRoot } from "react-dom/client"; import Home from "./app/page";createRoot(document.getElementById("root")).render(<Home />);',
    resolveDir: process.cwd(), loader: "tsx",
  }, outfile: out + "/public/app.js" }),
  build({ ...browser, entryPoints: ["forge/runtime.jsx"], jsx: "transform",
    outfile: out + "/public/runtime.js" }),
  build({ entryPoints: ["deploy/server.mjs"], platform: "node", target: "node22",
    bundle: true, format: "esm", outfile: out + "/server.mjs" }),
  copyFile("app/globals.css", out + "/public/app.css"),
  ...["alpine.jpg","peak.jpg","lake.jpg","favicon.svg"].map(name =>
    copyFile("public/" + name, out + "/public/" + name)),
  copyFile("deploy/Dockerfile", out + "/Dockerfile"),
  copyFile("deploy/.dockerignore", out + "/.dockerignore"),
  writeFile(out + "/package.json", JSON.stringify({
    name:"forge-ai-portable", private:true, type:"module",
    engines:{node:">=22.13"},scripts:{start:"node server.mjs"}
  },null,2)),
  writeFile(out + "/public/index.html", `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="description" content="用中文描述你的创意，生成、预览和修改一个可交互的 React 应用。">
<title>Forge AI · 应用工作台</title><link rel="icon" href="/favicon.svg">
<link rel="stylesheet" href="/app.css"><script defer src="/app.js"></script>
</head><body><div id="root"></div></body></html>`)
]);
