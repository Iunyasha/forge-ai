"""After bundling, run with the Gradio environment: python tests/test_modelscope.py"""
import importlib.util
import json
import os
import pathlib
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

os.environ["GLM_API_KEY"] = "fake-test-key"
os.environ["DEEPSEEK_API_KEY"] = "fake-deepseek-key"
os.environ["PUBLIC_ORIGIN"] = "https://testserver"
path = pathlib.Path(__file__).resolve().parents[1] / "dist/modelscope/app.py"
spec = importlib.util.spec_from_file_location("forge_api", path)
api = importlib.util.module_from_spec(spec)
spec.loader.exec_module(api)
client_class = httpx.AsyncClient


def mock_provider(handler):
    def stub(**kwargs):
        return client_class(transport=httpx.MockTransport(handler), **kwargs)
    return patch.object(api.httpx, "AsyncClient", stub)


with TestClient(api.app) as client:
    url = "/api/generate"
    config = client.get(url)
    assert config.json()["backup"] == "glm-4-flash-250414"
    assert config.json()["validator"] is True
    assert config.json()["configured"] is True and config.json()["deepseek"] is True
    assert "fake-" not in config.text
    with patch.object(api, "secret", ""):
        flags = client.get(url).json()
        assert flags["configured"] is False and flags["deepseek"] is True
    validate_url = "/api/validate"
    assert client.post(validate_url, headers={"Origin": "https://other.test"}, json={"js": "abc"}).status_code == 403
    assert client.post(validate_url, json={"js": "abc", "keys": [1]}).status_code == 400
    assert client.post(validate_url, json={"js": "abc", "keys": ["w"] * 17}).status_code == 400
    assert client.post(validate_url, json={"js": "a" * 410000}).status_code == 413
    assert client.post(validate_url, json={"js": "exports.default = () => null"}).json()["status"] == "passed"
    assert client.post(validate_url, json={"js": 'throw Error("broken")'}).json()["status"] == "error"
    print("ModelScope: 6 sandbox API cases passed")
    cases = [
        ([0], 200, api.MODEL), ([1302, 0], 200, api.BACKUP),
        (["1305", 0], 200, api.BACKUP), ([1305, 1302], 429, "两个免费模型"),
        ([1113], 429, "欠费"), ([1308], 429, "重置"), ([1310], 429, "重置"),
        ([1313], 429, "账户限制"), ([401], 401, "鉴权"),
    ]
    for plan, status, result in cases:
        sent = []

        def provider(request):
            assert str(request.url) == api.ENDPOINT
            assert request.headers["authorization"] == "Bearer fake-test-key"
            code = plan[len(sent)]
            sent.append(json.loads(request.content))
            if code == 401:
                return httpx.Response(401)
            if code:
                return httpx.Response(429, json={"error": {"code": code}})
            return httpx.Response(200, text="data: [DONE]\n\n")

        with mock_provider(provider):
            response = client.post("/api/generate", headers={"Origin": "https://testserver"},
                                   json={"prompt": "修改标题", "code": "current", "error": "repair"})
        assert response.status_code == status
        assert [p["model"] for p in sent] == [api.MODEL, api.BACKUP][:len(plan)]
        if len(plan) == 2:
            assert sent[0]["messages"] == sent[1]["messages"]
            assert "thinking" not in sent[1]
        if status == 200:
            assert response.headers["X-Forge-Model"] == result and "[DONE]" in response.text
        else:
            assert result in response.json()["error"]
    print(f"ModelScope: {len(cases)} cases passed")

    def generate(**overrides):
        return client.post(url, headers={"x-forge-key": "fake-user-glm-key"}, json={
            "provider": "deepseek", "prompt": "🌟", "code": "", **overrides,
        })

    chunk = 'data: {"choices":[{"delta":{"content":"应用","reasoning_content":"private"}}]}\r\n\r\n'
    done = "data: [DONE]\n\n"
    sent = []

    def stream(text):
        return httpx.Response(200, text=text, headers={"Content-Type": "text/event-stream"})

    def upstream():
        return stream(chunk + done)

    def router(request):
        assert str(request.url) == "https://api.router.ai/v1/chat/completions"
        assert request.headers["authorization"] == "Bearer fake-deepseek-key"
        assert "x-forge-key" not in request.headers and b"fake-" not in request.content
        payload = json.loads(request.content)
        assert payload["model"] == "deepseek-v4-flash" and payload["stream"] is True
        assert payload["max_tokens"] == 6000 and payload["thinking"] == {"type": "disabled"}
        sent.append(json.loads(payload["messages"][1]["content"]))
        return upstream()

    with mock_provider(router):
        with patch.object(api, "deepseek_secret", ""):
            assert client.get(url).json()["deepseek"] is False
            assert generate().status_code == 503
        assert generate(provider="unknown").status_code == 400
        assert generate(code="x" * 31999).status_code == 400
        assert not sent
        success = generate(code="x" * 31998, error="repair")
        assert success.headers["X-Forge-Model"] == "deepseek-v4-flash"
        event = json.loads(success.text.splitlines()[0].removeprefix("data:"))
        assert event["choices"][0]["delta"]["content"] == "应用"
        assert "[DONE]" in success.text and "private" not in success.text
        assert sent == [{"request": "🌟", "currentSource": "x" * 31998, "repairError": "repair"}]

        def offline():
            raise httpx.ConnectError("private")

        error = {"error": {"code": 1302, "message": "private"}}
        for upstream, status in [
            (lambda: httpx.Response(429, json=error), 429),
            (lambda: httpx.Response(307, headers={"Location": "https://other.test"}), 502),
            (offline, 502),
            (lambda: stream(chunk), 200),
            (lambda: stream(chunk + "data: " + json.dumps(error) + "\n\n" + done), 200),
            (lambda: stream(chunk + 'data: {"choices":[{"finish_reason":"length"}]}\n' + done), 200),
            (lambda: stream(chunk + 'data: {"choices":[{"error":"private"}]}\n' + done), 200),
        ]:
            previous = len(sent)
            result = generate()
            assert result.status_code == status and len(sent) == previous + 1
            assert "GLM" in result.text and "private" not in result.text and "fake-" not in result.text
            assert "error" in result.text and "[DONE]" not in result.text

        api.deepseek_calls.clear()
        sent.clear()
        upstream = offline
        midnight = 20000 * 86400
        with patch.object(api.time, "time", return_value=midnight + 43200) as now:
            for count in (8, 8, 4):
                for _ in range(count):
                    assert generate(error="repair").status_code == 502
                now.return_value += 599
                assert generate().status_code == 429
                now.return_value += 1
            assert generate().status_code == 429 and len(sent) == 20
            with mock_provider(lambda req: stream(done)):
                assert generate(provider="glm").headers["X-Forge-Model"] == api.MODEL
            now.return_value = midnight + 86400
            assert generate().status_code == 502 and len(sent) == 21
    print("ModelScope: DeepSeek routing, SSE errors and shared quotas passed")
