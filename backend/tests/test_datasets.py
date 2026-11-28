import io
import pytest
from fastapi.testclient import TestClient

from app.database import init_db
from app.main import app


@pytest.fixture()
def client(tmp_path, monkeypatch):
    db_file = tmp_path / "test_datasets.db"
    monkeypatch.setenv("DATABASE_PATH", str(db_file))
    init_db(str(db_file))
    with TestClient(app) as c:
        yield c


def test_upload_csv_and_crud(client: TestClient):
    csv_content = "question,reference\nWhat is RAGAS?,RAGAS is a RAG evaluation framework.\nWhat is FastAPI?,\n"
    resp = client.post(
        "/api/datasets/upload",
        data={"name": "Sample CSV", "description": "Test desc"},
        files={"file": ("sample.csv", io.BytesIO(csv_content.encode("utf-8")), "text/csv")},
    )
    assert resp.status_code == 201, resp.text
    data = resp.json()
    assert data["name"] == "Sample CSV"
    assert data["sample_count"] == 2
    assert data["samples"][0]["reference"] == "RAGAS is a RAG evaluation framework."
    assert data["samples"][1]["reference"] is None

    ds_id = data["id"]

    # Add sample manually
    add_resp = client.post(
        f"/api/datasets/{ds_id}/samples",
        json={"question": "What is SQLite?", "reference": "A local SQL database."},
    )
    assert add_resp.status_code == 201
    sample_id = add_resp.json()["id"]

    # Empty question validation
    bad_resp = client.post(
        f"/api/datasets/{ds_id}/samples",
        json={"question": "   ", "reference": "x"},
    )
    assert bad_resp.status_code == 422

    # Update sample
    upd_resp = client.put(
        f"/api/datasets/{ds_id}/samples/{sample_id}",
        json={"question": "What is SQLite3?", "reference": None},
    )
    assert upd_resp.status_code == 200
    assert upd_resp.json()["question"] == "What is SQLite3?"

    # Delete sample
    del_resp = client.delete(f"/api/datasets/{ds_id}/samples/{sample_id}")
    assert del_resp.status_code == 200


def test_upload_csv_rejects_missing_or_empty_question(client: TestClient):
    bad_csv_missing_col = "prompt,reference\nHello,World\n"
    resp1 = client.post(
        "/api/datasets/upload",
        data={"name": "Bad1"},
        files={"file": ("bad1.csv", io.BytesIO(bad_csv_missing_col.encode("utf-8")), "text/csv")},
    )
    assert resp1.status_code == 400

    bad_csv_empty_q = "question,reference\nWhat is X?,Ref\n   ,Ref2\n"
    resp2 = client.post(
        "/api/datasets/upload",
        data={"name": "Bad2"},
        files={"file": ("bad2.csv", io.BytesIO(bad_csv_empty_q.encode("utf-8")), "text/csv")},
    )
    assert resp2.status_code == 400


def test_upload_json_dataset(client: TestClient):
    json_content = '[{"question": "Q1", "reference": "R1"}, {"question": "Q2"}]'
    resp = client.post(
        "/api/datasets/upload",
        data={"name": "Sample JSON"},
        files={"file": ("sample.json", io.BytesIO(json_content.encode("utf-8")), "application/json")},
    )
    assert resp.status_code == 201
    assert resp.json()["sample_count"] == 2
