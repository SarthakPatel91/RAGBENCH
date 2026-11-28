import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import BaseModel

from app.database import init_db
from app.main import app


class _QueryRequest(BaseModel):
    question: str


stub_rag_app = FastAPI()


@stub_rag_app.post("/query")
def _stub_query(req: _QueryRequest):
    return {
        "answer": f"RAGAS evaluates RAG pipelines for: {req.question}",
        "contexts": ["RAGAS is an evaluation framework for Retrieval-Augmented Generation (RAG) applications."],
    }


@pytest.fixture()
def client(tmp_path, monkeypatch):
    db_file = tmp_path / "test_api.db"
    monkeypatch.setenv("DATABASE_PATH", str(db_file))
    init_db(str(db_file))
    with TestClient(app) as c:
        yield c


def test_config_and_test_connection_against_rag_stub(client: TestClient, monkeypatch):
    # Route httpx.AsyncClient calls inside rag_client to stub_rag_app via ASGITransport
    transport = httpx.ASGITransport(app=stub_rag_app)
    orig_async_client = httpx.AsyncClient

    def patched_async_client(*args, **kwargs):
        kwargs["transport"] = transport
        return orig_async_client(*args, **kwargs)

    monkeypatch.setattr("app.rag_client.httpx.AsyncClient", patched_async_client)

    # Update config to point at mock_rag /query
    put_resp = client.put(
        "/api/config",
        json={
            "endpoint_url": "http://mock-rag/query",
            "http_method": "POST",
            "headers": {},
            "auth_type": "none",
            "auth_token": "",
            "api_key_header": "X-API-Key",
            "body_template": '{"question": "{{question}}"}',
            "answer_path": "answer",
            "contexts_path": "contexts",
            "timeout_seconds": 10.0,
        },
    )
    assert put_resp.status_code == 200

    test_resp = client.post(
        "/api/config/test",
        json={"question": "What is RAGAS?"},
    )
    assert test_resp.status_code == 200
    body = test_resp.json()
    assert body["success"] is True
    assert body["status_code"] == 200
    assert "RAGAS" in body["extracted_answer"]
    assert len(body["extracted_contexts"]) >= 1
