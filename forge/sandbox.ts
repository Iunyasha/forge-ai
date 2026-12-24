type DataMap = Record<string, unknown>;
const promises = new Map<string, Promise<string>>();
function resource(name: string) {
  if (!promises.has(name))
    promises.set(
      name,
      fetch("/" + name)
        .then(async (res) => {
          if (!res.ok) throw Error("无法载入预览资源，请刷新页面");
          if (name.endsWith(".js")) return res.text();
          const blob = await res.blob();
          return new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });
        })
        .catch((e) => {
          promises.delete(name);
          throw e;
        }),
    );
  return promises.get(name)!;
}
const safe = (s: string) => s.replace(/<\/script/gi, "<\\/script");
export async function makeHTML(
  code: string,
  project: string,
  data: DataMap,
  uid: string,
  mode: "preview" | "inspect" | "standalone" = "preview",
) {
  const [{ transform }, runtime, assets] = await Promise.all([
    import("sucrase"),
    resource("runtime.js"),
    code.includes("assets[") || code.includes("assets.")
      ? Promise.all(["alpine.jpg", "lake.jpg", "peak.jpg"].map(resource))
      : [],
  ]);
  const js = transform(code, {
    transforms: ["jsx", "typescript", "imports"],
    jsxRuntime: "classic",
    production: true,
  }).code;
  const config = JSON.stringify({
    uid,
    data,
    standalone: mode === "standalone",
    inspecting: mode === "inspect",
    assets,
    project: "forge-" + project,
  }).replace(/</g, "\\u003c");
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';script-src 'unsafe-inline';img-src data: blob:;font-src data:;base-uri 'none';form-action 'none';object-src 'none'"><title>Forge App</title><style id="forge-base">@layer forge-reset{*{box-sizing:border-box}body{margin:0;font-family:Inter,-apple-system,BlinkMacSystemFont,"PingFang SC",Arial,sans-serif;color:#192038}button,input,textarea,select{font:inherit;color:inherit}button{cursor:pointer;background:none;border:none}button:active{transform:scale(.98)}button:hover{filter:brightness(.95)}input,select{min-width:0}#root{min-height:100vh}}</style></head><body><div id="root"></div><script>window.__config=${config}<\/script><script>${safe(runtime)}<\/script><script>window.__mount(function(exports,require){\n${safe(js)}\n})<\/script></body></html>`;
}
