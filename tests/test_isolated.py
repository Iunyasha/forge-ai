"""Run from the checkout with npm dependencies and quickjs-ng installed."""
import asyncio
import importlib.util
import json
import subprocess
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

root = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("isolated", root / "forge/isolated.py")
isolated = importlib.util.module_from_spec(spec)
sys.dont_write_bytecode = True
spec.loader.exec_module(isolated)


class IsolatedTests(unittest.IsolatedAsyncioTestCase):
    @classmethod
    def setUpClass(cls):
        cls.cases = json.loads(subprocess.check_output(
            ["node", str(root / "tests/isolated-fixtures.mjs")], cwd=root,
        ))

    async def check(self, js, expected, phrase="", keys=()):
        result = await isolated.validate(js, list(keys))
        self.assertEqual(set(result), {"status", "message"})
        self.assertEqual(result["status"], expected, result)
        self.assertIn(phrase, result["message"])
        self.assertLessEqual(len(result["message"]), 360)
        result["message"].encode("utf-8")

    async def test_module_and_render(self):
        await self.check(self.cases["app"], "passed")
        await self.check("throw Error('module failed')", "error", "module failed")
        await self.check("exports.other = 1", "error", "export default")
        await self.check(self.cases["child"], "error", "nested")
        await self.check("exports.default=()=>useEffect(()=>{throw Error('effect')})", "error", "effect")

    async def test_key_handlers_and_rerender(self):
        await self.check(self.cases["keyboard"], "passed", keys=["ArrowUp", " "])
        await self.check(self.cases["keyboard"], "error", "second move", ["ArrowUp", "ArrowUp", " "])
        await self.check("""
            exports.default = () => {
              useEffect(() => document.addEventListener("keyup", e => {
                if (e.code === "KeyW") throw Error("document up");
              }), []);
              return React.createElement("div");
            }
        """, "error", "document up", ["w"])
        await self.check("""
            exports.default = () => React.createElement("div", {
              onKeyDown: event => { if (event.keyCode === 13) throw Error("enter"); }
            });
        """, "error", "enter", ["Enter"])

    async def test_browser_fallback(self):
        with patch.object(importlib.util, "find_spec", return_value=None):
            await self.check(self.cases["app"], "skipped")
        await self.check(self.cases["dom"], "skipped")
        await self.check("exports.default=()=>document.querySelector('main')", "skipped")
        await self.check("exports.default=()=>setInterval(()=>{}, 50)", "skipped")
        await self.check("exports.default=()=>structuredClone({})", "skipped")
        await self.check("exports.default=()=>new URLSearchParams()", "skipped")
        await self.check("exports.default=()=>queueMicrotask(()=>{})", "skipped")
        await self.check("exports.default=async()=>null", "skipped")
        await self.check(self.cases["app"], "skipped", keys=["ArrowLeft"])

    async def test_no_host_api_or_shared_globals(self):
        with patch.object(subprocess, "run", wraps=subprocess.run) as run:
            await self.check("""
                for (const name of ['process','Buffer','Deno','Bun','os','std','Python','readFile']) {
                  if (name in globalThis) throw Error('host API');
                }
                globalThis.previousRun = true;
                exports.default = () => React.createElement('p');
            """, "passed")
            self.assertEqual(run.call_args.kwargs["env"], {})
            self.assertIn("-I", run.call_args.args[0])
            self.assertIn("-S", run.call_args.args[0])
        await self.check("if (globalThis.previousRun) throw Error('leak'); exports.default=()=>1", "passed")
        await self.check("require('node:fs')", "error", "不支持的依赖")

    async def test_limits_and_recovery(self):
        await self.check("for(;;){}", "error", "超时")
        await self.check("new ArrayBuffer(128 * 1024 * 1024)", "error", "内存")
        with patch.object(isolated, "_timeout", 0.04):
            await self.check("for(;;){}", "error", "超时")
        await self.check(self.cases["app"], "passed")
        await self.check("throw Error('x'.repeat(10000))", "error", "xxxxx")
        await self.check(r"throw Error('bad \ud800')", "error", "bad")

    async def test_concurrency(self):
        results = await asyncio.gather(*(isolated.validate("while(true){}", []) for _ in range(5)))
        self.assertEqual(sorted(r["status"] for r in results), ["error"] * 2 + ["skipped"] * 3)
        await self.check(self.cases["app"], "passed")

    async def test_reject_invalid_payload_before_spawn(self):
        with patch.object(subprocess, "run") as run:
            for code, keys in [("a" * 240001, []), ("x", [1]), ("x", ["a"] * 17), ("x", ["a" * 33])]:
                await self.check(code, "skipped", keys=keys)
            run.assert_not_called()


if __name__ == "__main__":
    unittest.main()
