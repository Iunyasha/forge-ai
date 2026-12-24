"""Forge AI on ModelScope. Run python app.py --bundle after node deploy/build.mjs."""
import asyncio
import json
import os
import re
import shutil
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ASSETS = "index.html app.js app.css runtime.js favicon.svg alpine.jpg lake.jpg peak.jpg".split()
MODEL = "glm-4.7-flash"
ENDPOINT = "https://open.bigmodel.cn/api/paas/v4/chat/completions"


def bundle():
    """Build a flat upload directory. Only copy the allowlisted public files."""
    dest = ROOT / "dist/modelscope"
    dest.mkdir(parents=True, exist_ok=True)
    for asset in ASSETS:
        shutil.copyfile(ROOT / "dist/portable/public" / asset, dest / asset)
    source = (ROOT / "app/api/generate/route.ts").read_text(encoding="utf-8")
    prompt = re.search(r"const system = `([^`]+)`;", source)
    if not prompt or "${" in prompt[1]:
        raise ValueError("Check the generation prompt in route.ts before packaging")
    (dest / "system.txt").write_text(prompt[1], encoding="utf-8")
    shutil.copyfile(__file__, dest / "app.py")
    print("Ready:", dest)


if __name__ == "__main__" and sys.argv[1:] == ["--bundle"]:
    bundle()
    sys.exit()

os.environ.setdefault("GRADIO_ANALYTICS_ENABLED", "False")
import gradio as gr
import httpx
import uvicorn
from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, StreamingResponse
from starlette.middleware.gzip import GZipMiddleware

app = FastAPI(title="Forge AI", docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(GZipMiddleware, minimum_size=1500)
secret = (os.getenv("GLM_API_KEY") or os.getenv("ZHIPU_API_KEY") or "").strip()
system = (ROOT / "system.txt").read_text(encoding="utf-8")
windows = {}


def asset_handler(name):
    async def serve():
        return FileResponse(ROOT / name, headers={
            "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "strict-origin-when-cross-origin",
        })
    return serve


for path in ASSETS:
    app.add_api_route("/" + path, asset_handler(path), methods=["GET", "HEAD"])


def limited(client, maximum):
    now = time.monotonic()
    if len(windows) > 2000:
        for key, (expiry, _) in list(windows.items()):
            if expiry <= now:
                del windows[key]
    if len(windows) > 3000:
        return True
    until, count = windows.get(client, (0, 0))
    if until <= now:
        until, count = now + 600, 0
    windows[client] = (until, count + 1)
    return count >= maximum


def fail(status, reason):
    return JSONResponse({"error": reason}, status_code=status, headers={"Cache-Control": "no-store"})


@app.get("/api/generate")
async def config():
    return JSONResponse({"configured": bool(secret), "model": MODEL}, headers={"Cache-Control": "no-store"})


@app.post("/api/generate")
async def generate(request: Request):
    headers = request.headers
    origin = headers.get("origin")
    host = headers.get("host", "")
    expected = os.getenv("PUBLIC_ORIGIN", "").rstrip("/")
    if origin and origin not in ([expected] if expected else ["https://" + host, "http://" + host]):
        return fail(403, "仅支持从本站提交需求")
    if headers.get("content-type", "").split(";")[0].strip() != "application/json":
        return fail(400, "需要 JSON 请求")
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > 160000:
            return fail(413, "请求过大")
        data.extend(chunk)
    try:
        body = json.loads(data)
    except (ValueError, RecursionError):
        return fail(400, "请求格式不正确")
    if not isinstance(body, dict):
        return fail(400, "请求格式不正确")
    prompt, code = body.get("prompt"), body.get("code")
    if (not isinstance(prompt, str) or not prompt.strip() or len(prompt) > 2400
            or not isinstance(code, str) or len(code) > 80000):
        return fail(400, "请精简需求或项目代码")
    own = headers.get("x-forge-key", "").strip()
    key = own or secret
    if not key:
        return fail(401, "请先连接智谱，或使用本地模板创建应用。")
    if not re.fullmatch(r"[!-~]{1,300}", key):
        return fail(401, "请检查智谱密钥格式")
    client = request.client.host if request.client else "local"
    if limited("ip:" + client, 18) or (not own and limited("all", 90)):
        return fail(429, "调用过于频繁，请稍后再试。")
    message = json.dumps({
        "request": prompt, "currentSource": code, "repairError": str(body.get("error") or "")[:600],
    }, ensure_ascii=False)
    guidance = system + (
        "\n优先使用原生 HTML、CSS 和内联 svg，禁止引用未定义的组件，"
        "不要从 Icons 中猜测不存在的图标。简单应用尽量控制在 100 行以内。"
    )
    if "React error #130" in message or "Element type is invalid" in message:
        guidance += "上次渲染了未定义的组件。修复时移除所有图标组件及第三方组件，全部改用原生元素。"
    payload = {
        "model": MODEL, "stream": True, "thinking": {"type": "disabled"},
        "max_tokens": 6800, "temperature": 0.4,
        "messages": [{"role": "system", "content": guidance}, {"role": "user", "content": message}],
    }
    session = httpx.AsyncClient(timeout=httpx.Timeout(150, connect=12))
    try:
        req = session.build_request("POST", ENDPOINT, json=payload, headers={"Authorization": "Bearer " + key})
        # Only retry a rejected request if the provider explicitly says it is busy.
        # Never replay a stream, an account quota error, or a user cancellation.
        for delay in (4, 10, 0):
            response = await session.send(req, stream=True)
            if response.status_code != 429 or not delay:
                break
            await response.aread()
            try:
                busy = str(response.json()["error"]["code"]) == "1305"
                wait = max(delay, int(response.headers.get("retry-after", "0")))
            except (ValueError, TypeError, KeyError):
                break
            if not busy or wait > 15:
                break
            await response.aclose()
            await asyncio.sleep(wait)
            if await request.is_disconnected():
                await session.aclose()
                return fail(499, "已取消生成")
    except (httpx.HTTPError, UnicodeError):
        await session.aclose()
        return fail(502, "连接智谱失败或超时，请稍后重试。")
    if response.status_code != 200:
        status = response.status_code
        await response.aclose()
        await session.aclose()
        if status in (401, 403):
            return fail(status, "智谱鉴权未通过，请检查密钥与模型权限。")
        if status == 429:
            return fail(429, "智谱调用额度或频率已达限制，请稍后重试。")
        return fail(502, "智谱暂时无法完成生成，请稍后重试。")

    async def events():
        try:
            async for part in response.aiter_bytes():
                yield part
        except httpx.HTTPError:
            yield b'\n\ndata: {"error":true}\n\n'
        finally:
            await response.aclose()
            await session.aclose()

    return StreamingResponse(events(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no"})


# ModelScope serves its own Gradio shell at /. Keep the isolated React document
# on the same origin as the API, so it needs neither external JS nor CORS.
@app.get("/workspace")
async def workspace():
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    # The enclosing share URL remains constant. Restore the selected project
    # for this tab on refresh, without putting business records in the URL.
    restore = """<script>
    try {
      const key = 'forge.active';
      const last = sessionStorage.getItem(key);
      if (!location.hash && last && /^#[0-9a-f-]{36}$/i.test(last))
        history.replaceState(null, '', location.pathname + last);
      addEventListener('pagehide', () => sessionStorage.setItem(key, location.hash));
    } catch {}
    </script>"""
    return HTMLResponse(html.replace("</head>", restore + "</head>"),
                        headers={"Cache-Control": "no-store"})


with gr.Blocks(title="Forge AI · 应用工作台", analytics_enabled=False, fill_width=True) as studio:
    gr.HTML(
        '<iframe data-iframe-height title="Forge AI 工作台" src="/workspace" '
        'style="display:block;width:100%;height:100dvh;border:none;background:#fff" '
        'allow="clipboard-write; fullscreen"></iframe>',
        container=False, padding=False,
    )

app = gr.mount_gradio_app(
    app, studio, path="/", ssr_mode=False, footer_links=[], max_file_size="1mb",
    blocked_paths=[str(ROOT)], enable_monitoring=False,
    css=".gradio-container, .main, .contain {padding:0!important; margin:0!important; max-width:none!important} footer{display:none!important}",
)


if __name__ == "__main__":
    uvicorn.run(app, host=os.getenv("BIND_HOST", "0.0.0.0"),
                port=int(os.getenv("PORT", "7860")), access_log=False)
