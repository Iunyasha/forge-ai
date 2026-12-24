"""Forge AI on ModelScope. Run python app.py --bundle after node deploy/build.mjs."""
import importlib.util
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
BACKUP = "glm-4-flash-250414"
ENDPOINT = "https://open.bigmodel.cn/api/paas/v4/chat/completions"
DEEPSEEK_MODEL = "deepseek-v4-flash"
DEEPSEEK_ENDPOINT = "https://api.router.ai/v1/chat/completions"
DEEPSEEK_FAILURE = "DeepSeek 未能完成生成，请切换到 GLM 后重试。"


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
    for name in ("isolated.py", "isolated.js"):
        shutil.copyfile(ROOT / "forge" / name, dest / name)
    shutil.copyfile(ROOT / "requirements.txt", dest / "requirements.txt")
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
deepseek_secret = (os.getenv("DEEPSEEK_API_KEY") or "").strip()
if not re.fullmatch(r"[!-~]{1,300}", deepseek_secret):
    deepseek_secret = ""
deepseek_calls = []
system = (ROOT / "system.txt").read_text(encoding="utf-8")
windows = {}
spec = importlib.util.spec_from_file_location("forge_isolated", ROOT / "isolated.py")
isolated = importlib.util.module_from_spec(spec)
spec.loader.exec_module(isolated)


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


def deepseek_limited():
    # Reserve one call across all visitors, including repairs and failed calls.
    # Recent timestamps survive UTC midnight for the rolling ten-minute limit.
    now = time.time()
    midnight = now - now % 86400
    recent = now - 600
    deepseek_calls[:] = [t for t in deepseek_calls if t >= midnight or t > recent]
    if sum(t >= midnight for t in deepseek_calls) >= 20 or sum(t > recent for t in deepseek_calls) >= 8:
        return True
    deepseek_calls.append(now)
    return False


async def deepseek_events(response):
    # Whitelist content deltas only. Never relay provider diagnostics, even on
    # an already-open stream. A premature EOF invalidates partial code.
    has_text = False
    async for line in response.aiter_lines():
        if re.match(r"^event:\s*error", line, re.I):
            break
        if not line.startswith("data:"):
            continue
        data = line[5:].strip()
        if not data:
            continue
        if data == "[DONE]":
            if has_text:
                yield b"data: [DONE]\n\n"
                return
            break
        event = json.loads(data)
        if not isinstance(event, dict) or event.get("error") or not isinstance(event.get("choices"), list):
            break
        if not event["choices"]:
            continue
        choice = event["choices"][0]
        if (not isinstance(choice, dict) or choice.get("error")
                or choice.get("finish_reason") not in (None, "", "stop")):
            break
        delta = choice.get("delta")
        if delta is None:
            continue
        if not isinstance(delta, dict) or delta.get("error"):
            break
        content = delta.get("content")
        if content is None or content == "":
            continue
        if not isinstance(content, str):
            break
        if content.strip():
            has_text = True
        clean = json.dumps({"choices": [{"delta": {"content": content}}]}, ensure_ascii=False)
        yield ("data: " + clean + "\n\n").encode()
    raise ValueError("Incomplete DeepSeek stream")


def fail(status, reason):
    return JSONResponse({"error": reason}, status_code=status, headers={"Cache-Control": "no-store"})


@app.get("/api/generate")
async def config():
    return JSONResponse({
        "configured": bool(secret), "deepseek": bool(deepseek_secret),
        "model": MODEL, "backup": BACKUP, "validator": True,
    }, headers={"Cache-Control": "no-store"})


@app.post("/api/validate")
async def validate(request: Request):
    origin = request.headers.get("origin")
    host = request.headers.get("host", "")
    expected = os.getenv("PUBLIC_ORIGIN", "").rstrip("/")
    if origin and origin not in ([expected] if expected else ["https://" + host, "http://" + host]):
        return fail(403, "仅支持从本站提交检查")
    if request.headers.get("content-type", "").split(";")[0].strip() != "application/json":
        return fail(400, "需要 JSON 请求")
    client = request.client.host if request.client else "local"
    if limited("validate:" + client, 70) or limited("validate:global", 240):
        return fail(429, "检查频繁，请稍后再试")
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > 400000:
            return fail(413, "检查请求过大")
        data.extend(chunk)
    try:
        body = json.loads(data)
    except (ValueError, RecursionError):
        return fail(400, "请求格式不正确")
    if not isinstance(body, dict):
        return fail(400, "请求格式不正确")
    js, keys = body.get("js"), body.get("keys", [])
    if (not isinstance(js, str) or not js or len(js) > 240000 or not isinstance(keys, list)
            or len(keys) > 16 or any(not isinstance(k, str) or len(k) > 32 for k in keys)):
        return fail(400, "检查参数不正确")
    result = await isolated.validate(js, keys)
    return JSONResponse(result, headers={"Cache-Control": "no-store"})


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
    provider = body.get("provider", "glm")
    if provider not in ("glm", "deepseek"):
        return fail(400, "不支持所选模型服务。")
    deepseek = provider == "deepseek"
    if deepseek:
        # Match JavaScript string lengths, including non-BMP characters.
        if len((prompt + code).encode("utf-16-le", "surrogatepass")) > 32000 * 2:
            return fail(400, "DeepSeek 的需求和源码合计最多 32000 字符，请精简或切换到 GLM。")
        key = deepseek_secret
        if not key:
            return fail(503, "DeepSeek 暂未配置，请切换到 GLM。")
    else:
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
        "stream": True, "max_tokens": 6000 if deepseek else 6800,
        "temperature": 0.15 if body.get("error") else 0.3,
        "messages": [{"role": "system", "content": guidance}, {"role": "user", "content": message}],
    }
    session = httpx.AsyncClient(timeout=httpx.Timeout(150, connect=12), follow_redirects=False)
    # One logical generation. Only an explicit refusal before a stream starts
    # can switch models. Do not replay partial output or a cancelled request.
    streaming = False
    try:
        for selected in ((DEEPSEEK_MODEL,) if deepseek else (MODEL, BACKUP)):
            if await request.is_disconnected():
                return fail(499, "已取消生成")
            if deepseek and deepseek_limited():
                return fail(429, "DeepSeek 已达调用限额（10 分钟 8 次，每 UTC 日 20 次），请切换到 GLM。")
            params = {**payload, "model": selected}
            if selected != BACKUP:
                params["thinking"] = {"type": "disabled"}
            req = session.build_request("POST", DEEPSEEK_ENDPOINT if deepseek else ENDPOINT, json=params,
                                        headers={"Authorization": "Bearer " + key})
            response = await session.send(req, stream=True)
            status = response.status_code
            if status == 200:
                streaming = True
                break
            if deepseek:
                await response.aclose()
                return fail(429 if status == 429 else 502, DEEPSEEK_FAILURE)
            code_id = ""
            try:
                if status == 429:
                    await response.aread()
                    code_id = str(response.json()["error"]["code"])
            except (ValueError, KeyError, TypeError):
                pass
            finally:
                await response.aclose()
            if status in (401, 403):
                return fail(status, "智谱鉴权未通过，请检查密钥与模型权限。")
            if status != 429:
                return fail(502, "智谱暂时无法完成生成，请稍后重试。")
            if code_id in ("1302", "1305"):
                if selected == MODEL:
                    continue
                return fail(429, "两个免费模型当前均限流或繁忙，请稍后再试。")
            if code_id == "1113":
                return fail(429, "智谱返回账户欠费（1113），请检查账户状态。")
            if code_id in ("1308", "1310"):
                return fail(429, "智谱使用额度已达上限，请等待额度重置。")
            return fail(429, "智谱拒绝了本次请求（429），请查看账户限制或稍后重试。")
    except (httpx.HTTPError, httpx.InvalidURL, UnicodeError):
        if deepseek:
            return fail(502, DEEPSEEK_FAILURE)
        return fail(502, "连接智谱失败或超时，请稍后重试。")
    finally:
        if not streaming:
            await session.aclose()

    async def events():
        try:
            async for part in (deepseek_events(response) if deepseek else response.aiter_bytes()):
                yield part
        except (httpx.HTTPError, httpx.StreamError, ValueError, RecursionError):
            error = json.dumps({"error": DEEPSEEK_FAILURE if deepseek else True}, ensure_ascii=False)
            yield ("\n\ndata: " + error + "\n\n").encode()
        finally:
            await response.aclose()
            await session.aclose()

    return StreamingResponse(events(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no",
                                      "X-Forge-Model": selected})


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
