import io
import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import BaseModel

from app.database import init_db
from app.evaluator import REFERENCE_MISSING_NOTE, evaluate_sample
from app.main import app
from app.tips import generate_tips


class _QueryRequest(BaseModel):
    question: str


_stub_rag_app = FastAPI()


@_stub_rag_app.post("/query")
def _stub_query(req: _QueryRequest):
    return {
        "answer": f"Stub answer for: {req.question}",
        "contexts": ["Stub context chunk."],
    }


@pytest.mark.anyio
async def test_missing_reference_marks_context_metrics_na():
    called_with_metrics = []

    def fake_eval_runner(sample, active_metrics):
        called_with_metrics.extend([type(m).__name__ for m in active_metrics])
        return {"faithfulness": 0.9, "answer_relevancy": 0.85}

    out = await evaluate_sample(
        question="What is RAGAS?",
        answer="RAGAS evaluates RAG pipelines.",
        contexts=["RAGAS is an evaluation framework."],
        reference=None,
        selected_metrics=[
            "faithfulness",
            "answer_relevancy",
            "context_precision",
            "context_recall",
        ],
        ragas_llm=object(),  # type: ignore[arg-type]
        ragas_embeddings=object(),  # type: ignore[arg-type]
        eval_runner=fake_eval_runner,
    )

    assert out.scores["faithfulness"] == 0.9
    assert out.scores["answer_relevancy"] == 0.85
    assert out.scores["context_precision"] is None
    assert out.notes["context_precision"] == REFERENCE_MISSING_NOTE
    assert out.scores["context_recall"] is None
    assert out.notes["context_recall"] == REFERENCE_MISSING_NOTE
    assert "LLMContextRecall" not in called_with_metrics
    assert "LLMContextPrecisionWithReference" not in called_with_metrics


def test_tips_hypotheses_generated_for_low_metrics():
    tips = generate_tips(
        {
            "faithfulness": 0.42,
            "answer_relevancy": 0.88,
            "context_precision": 0.61,
            "context_recall": None,
        }
    )
    metrics = {t.metric: t for t in tips}
    assert "faithfulness" in metrics
    assert metrics["faithfulness"].severity == "high"
    assert "context_precision" in metrics
    assert metrics["context_precision"].severity == "medium"
    assert "answer_relevancy" not in metrics
    assert "context_recall" not in metrics


def test_full_run_with_rag_stub_and_export(tmp_path, monkeypatch):
    db_file = tmp_path / "test_run.db"
    monkeypatch.setenv("DATABASE_PATH", str(db_file))
    init_db(str(db_file))

    transport = httpx.ASGITransport(app=_stub_rag_app)
    orig_async_client = httpx.AsyncClient

    def patched_async_client(*args, **kwargs):
        kwargs["transport"] = transport
        return orig_async_client(*args, **kwargs)

    monkeypatch.setattr("app.rag_client.httpx.AsyncClient", patched_async_client)
    monkeypatch.setattr("app.routes.run_routes.build_ragas_models", lambda: (object(), object()))

    async def fake_evaluate_sample(
        question, answer, contexts, reference, selected_metrics, ragas_llm, ragas_embeddings
    ):
        from app.evaluator import SampleEvalOutput

        scores = {"faithfulness": 0.92, "answer_relevancy": 0.81}
        notes = {}
        if reference:
            scores["context_precision"] = 0.78
            scores["context_recall"] = 0.84
        else:
            scores["context_precision"] = None
            scores["context_recall"] = None
            notes["context_precision"] = REFERENCE_MISSING_NOTE
            notes["context_recall"] = REFERENCE_MISSING_NOTE
        return SampleEvalOutput(scores=scores, notes=notes)

    monkeypatch.setattr("app.routes.run_routes.evaluate_sample", fake_evaluate_sample)

    with TestClient(app) as client:
        client.put(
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

        csv_content = "question,reference\nWhat is RAGAS?,RAGAS evaluates RAG.\nWhat is FastAPI?,\n"
        ds_resp = client.post(
            "/api/datasets/upload",
            data={"name": "Eval DS"},
            files={"file": ("ds.csv", io.BytesIO(csv_content.encode("utf-8")), "text/csv")},
        )
        ds_id = ds_resp.json()["id"]

        run_resp = client.post(
            "/api/runs",
            json={
                "dataset_id": ds_id,
                "metrics": [
                    "faithfulness",
                    "answer_relevancy",
                    "context_precision",
                    "context_recall",
                ],
            },
        )
        assert run_resp.status_code == 201
        run_id = run_resp.json()["id"]

        run_detail = client.get(f"/api/runs/{run_id}").json()
        assert run_detail["status"] == "completed"
        assert run_detail["completed_samples"] == 2
        assert run_detail["avg_faithfulness"] == 0.92

        results = client.get(f"/api/runs/{run_id}/results").json()
        assert len(results) == 2
        assert results[0]["context_recall"] == 0.84
        assert results[1]["context_recall"] is None
        assert results[1]["context_recall_note"] == REFERENCE_MISSING_NOTE

        csv_export = client.get(f"/api/runs/{run_id}/export?format=csv")
        assert csv_export.status_code == 200
        assert "N/A – reference missing" in csv_export.text

        json_export = client.get(f"/api/runs/{run_id}/export?format=json")
        assert json_export.status_code == 200
        assert json_export.json()["run"]["id"] == run_id
