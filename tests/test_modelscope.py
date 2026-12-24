"""After bundling, run with the Gradio environment: python tests/test_modelscope.py"""
import importlib.util
import json
import os
import pathlib
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

os.environ["GLM_API_KEY"] = "fake-test-key"
os.environ["PUBLIC_ORIGIN"] = "https://testserver"
path = pathlib.Path(__file__).resolve().parents[1] / "dist/modelscope/app.py"
spec = importlib.util.spec_from_file_location("forge_api", path)
api = importlib.util.module_from_spec(spec)
spec.loader.exec_module(api)
client_class = httpx.AsyncClient

with TestClient(api.app) as client:
    assert client.get("/api/generate").json()["backup"] == "glm-4-flash-250414"
    assert client.get("/api/generate").json()["validator"] is True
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
            assert request.headers["authorization"] == "Bearer fake-test-key"
            code = plan[len(sent)]
            sent.append(json.loads(request.content))
            if code == 401:
                return httpx.Response(401)
            if code:
                return httpx.Response(429, json={"error": {"code": code}})
            return httpx.Response(200, text="data: [DONE]\n\n")

        def stub(**kwargs):
            return client_class(transport=httpx.MockTransport(provider), **kwargs)

        with patch.object(api.httpx, "AsyncClient", stub):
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
