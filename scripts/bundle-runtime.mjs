import { build } from "esbuild";
await build({
  entryPoints: ["forge/runtime.jsx"],
  outfile: "public/runtime.js",
  bundle: true,
  platform: "browser",
  format: "iife",
  target: "es2020",
  minify: true,
  define: { "process.env.NODE_ENV": '"production"' },
});
