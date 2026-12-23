import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { gzipSync } from "node:zlib";
import { POST, GET } from "../app/api/generate/route.ts";

const port = Number(process.env.PORT || "7860");
const origin = process.env.PUBLIC_ORIGIN ? new URL(process.env.PUBLIC_ORIGIN).origin : null;
const assets = new Map();
for (const [name, type] of Object.entries({
  "index.html":"text/html; charset=utf-8", "app.css":"text/css; charset=utf-8",
  "app.js":"text/javascript; charset=utf-8", "runtime.js":"text/javascript; charset=utf-8",
  "favicon.svg":"image/svg+xml", "peak.jpg":"image/jpeg",
  "lake.jpg":"image/jpeg", "alpine.jpg":"image/jpeg",
})) {
  const data = readFileSync(new URL("./public/" + name, import.meta.url));
  assets.set("/" + name, { type, data, gzip: type.startsWith("text/") ? gzipSync(data) : null });
}
assets.set("/",assets.get("/index.html"));

function error(res, status, message) {
  if (res.headersSent) { res.destroy(); return; }
  res.writeHead(status, {"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
  res.end(JSON.stringify({ error: message }));
}
const server = createServer(async (req, res) => {
  try {
    const path = req.url.split("?")[0];
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    const asset = assets.get(path);
    if (asset && (req.method === "GET" || req.method === "HEAD")) {
      const gz = asset.gzip && /\bgzip\b/.test(req.headers["accept-encoding"] || "");
      const bytes = gz ? asset.gzip : asset.data;
      res.writeHead(200, {"Content-Type":asset.type, "Content-Length":bytes.length,
        "Cache-Control":"no-cache","Vary":"Accept-Encoding", ...(gz ? {"Content-Encoding":"gzip"} : {})});
      res.end(req.method === "HEAD" ? undefined : bytes);
      return;
    }
    if (path !== "/api/generate") return error(res,404,"找不到此页面");
    if (req.method !== "GET" && req.method !== "POST") return error(res,405,"此请求方法不可用");
    const abort = new AbortController();
    res.on("close", () => { if (!res.writableFinished) abort.abort(); });
    let result;
    if (req.method === "GET") result = GET();
    else {
      if (!req.headers["content-type"]?.includes("application/json")) return error(res,400,"需要 JSON 请求");
      const address = origin || "https://" + req.headers.host;
      if (origin && req.headers.origin && req.headers.origin !== origin) return error(res,403,"仅支持从本站提交需求");
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 160000) return error(res,413,"请求过大");
        chunks.push(chunk);
      }
      const headers = new Headers();
      for (const h of ["content-type","origin","x-forge-key"]) {
        if (req.headers[h]) headers.set(h,req.headers[h]);
      }
      const forwarded = req.headers["x-forwarded-for"]?.split(",").at(-1)?.trim();
      headers.set("x-real-ip", (process.env.TRUST_PROXY === "1" && forwarded) || req.socket.remoteAddress || "local");
      result = await POST(new Request(address + path, {
        method:"POST", headers, body: Buffer.concat(chunks), signal:abort.signal,
      }));
    }
    res.writeHead(result.status, Object.fromEntries(result.headers));
    if (result.body) await pipeline(Readable.fromWeb(result.body), res);
    else res.end();
  } catch { if (!res.destroyed) error(res,500,"请求处理失败，请重试"); }
});
server.listen(port, process.env.BIND_HOST || "0.0.0.0", () => console.log("Forge AI listening on port",port));
