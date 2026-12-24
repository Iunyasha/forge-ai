"""One disposable QuickJS runtime per check, callable from the ModelScope API."""
import asyncio
import importlib.util
import json
import os
import subprocess
import sys
import threading
from pathlib import Path


_slots = threading.BoundedSemaphore(2)
_script = Path(__file__).resolve()
_timeout = 1.5


def _result(status, message):
    return {"status": status, "message": message}


def _skip():
    return _result("skipped", "隔离运行暂不可用，继续浏览器验证。")


def _run(payload):
    # Keep the slot until run() has killed and reaped the process, even when
    # the HTTP request is cancelled. Never queue work behind a busy sandbox.
    if not _slots.acquire(blocking=False):
        return _result("skipped", "隔离运行繁忙，继续浏览器验证。")
    try:
        # A managed host may install dependencies in the app user's site.
        # Resolve the package without importing the native engine in the API.
        package = importlib.util.find_spec("quickjs")
        if not package or not package.origin:
            return _skip()
        site = str(Path(package.origin).resolve().parent.parent)
        child = subprocess.run(
            [sys.executable, "-I", "-S", "-B", "-X", "utf8", str(_script), site],
            input=payload, env={}, cwd=os.path.abspath(os.sep), close_fds=True,
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=_timeout,
        )
        if child.returncode < 0:
            return _result("error", "隔离进程异常中断，请检查内存用量和递归。")
        if child.returncode != 0 or len(child.stdout) > 4096:
            return _skip()
        data = json.loads(child.stdout)
        if (isinstance(data, dict) and data.get("status") in ("passed", "error", "skipped")
                and isinstance(data.get("message"), str)):
            # JS strings (including a truncated message) can contain lone
            # UTF-16 surrogates. A JSONResponse must be encodable as UTF-8.
            message = data["message"][:360].encode("utf-8", "replace").decode("utf-8")
            return _result(data["status"], message)
    except subprocess.TimeoutExpired:
        return _result("error", "隔离运行超时，请检查死循环或过大的计算。")
    except (OSError, ValueError, RecursionError):
        pass
    finally:
        _slots.release()
    return _skip()


async def validate(js: str, keys: list) -> dict:
    """Accept Sucrase's CommonJS output only. No project data or API credentials."""
    if (not isinstance(js, str) or not 0 < len(js) <= 240000
            or not isinstance(keys, list) or len(keys) > 16
            or any(not isinstance(key, str) or not 0 < len(key) <= 32 for key in keys)):
        return _result("skipped", "代码或按键超出隔离运行范围，继续浏览器验证。")
    payload = json.dumps([js, keys]).encode("ascii")
    return await asyncio.to_thread(_run, payload)


def _worker():
    import resource

    # -S suppresses site startup hooks. Load only the required dependency.
    sys.path.append(sys.argv[1])
    import quickjs

    # Apply OS limits only to this child. macOS cannot reliably cap RLIMIT_AS.
    limits = [(resource.RLIMIT_CORE, 0), (resource.RLIMIT_FSIZE, 0),
              (resource.RLIMIT_CPU, 1), (resource.RLIMIT_NOFILE, 16)]
    if sys.platform.startswith("linux"):
        limits.append((resource.RLIMIT_AS, 128 * 1024 * 1024))
    for kind, value in limits:
        _, hard = resource.getrlimit(kind)
        if hard != resource.RLIM_INFINITY:
            value = min(value, hard)
        resource.setrlimit(kind, (value, value))

    harness = _script.with_suffix(".js").read_text(encoding="utf-8")
    payload = sys.stdin.read(3_000_000)
    context = quickjs.Context()
    context.set_memory_limit(24 * 1024 * 1024)
    context.set_max_stack_size(512 * 1024)
    context.set_time_limit(0.25)
    # No Python callbacks, module loader, filesystem, network or process APIs.
    # Only the fixed harness is compiled here. Source arrives as JSON data.
    try:
        result = context.eval(harness)(context.parse_json(payload))
        if isinstance(result, str) and len(result) <= 4096:
            return json.loads(result)
    except quickjs.JSException as exc:
        if "interrupted" in str(exc):
            return _result("error", "隔离运行超时，请检查死循环或过大的计算。")
        if "out of memory" in str(exc):
            return _result("error", "隔离运行超出内存限制，请检查数组和循环。")
    return _skip()


if __name__ == "__main__":
    print(json.dumps(_worker()))
