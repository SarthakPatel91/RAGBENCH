import csv
import io
import json
from typing import Any

from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from app.database import get_connection, utc_now_iso
from app.models import (
    DatasetCreate,
    DatasetDetail,
    DatasetSampleCreate,
    DatasetSampleResponse,
    DatasetSummary,
)

router = APIRouter(prefix="/api/datasets", tags=["datasets"])


def _parse_csv_samples(raw_text: str) -> list[DatasetSampleCreate]:
    reader = csv.DictReader(io.StringIO(raw_text))
    if not reader.fieldnames:
        raise HTTPException(status_code=400, detail="CSV file is empty or missing a header row.")

    field_map = {name.strip().lower(): name for name in reader.fieldnames if name is not None}
    if "question" not in field_map:
        raise HTTPException(
            status_code=400,
            detail="CSV must contain a 'question' column (and optional 'reference' column).",
        )

    q_col = field_map["question"]
    r_col = field_map.get("reference")

    samples: list[DatasetSampleCreate] = []
    for idx, row in enumerate(reader, start=2):
        q_val = (row.get(q_col) or "").strip()
        if not q_val:
            raise HTTPException(
                status_code=400,
                detail=f"CSV row {idx} has an empty or missing 'question'.",
            )
        r_val = (row.get(r_col) or "").strip() if r_col else ""
        samples.append(DatasetSampleCreate(question=q_val, reference=r_val or None))

    if not samples:
        raise HTTPException(status_code=400, detail="CSV file contains no data rows.")
    return samples


def _parse_json_samples(raw_text: str) -> list[DatasetSampleCreate]:
    try:
        parsed: Any = json.loads(raw_text)
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=400, detail=f"Invalid JSON file: {exc}") from exc

    if isinstance(parsed, dict):
        if isinstance(parsed.get("samples"), list):
            items = parsed["samples"]
        elif isinstance(parsed.get("data"), list):
            items = parsed["data"]
        else:
            raise HTTPException(
                status_code=400,
                detail="JSON object must contain a 'samples' or 'data' array.",
            )
    elif isinstance(parsed, list):
        items = parsed
    else:
        raise HTTPException(
            status_code=400,
            detail="JSON file must be an array of {question, reference?} objects.",
        )

    samples: list[DatasetSampleCreate] = []
    for idx, item in enumerate(items, start=1):
        if not isinstance(item, dict):
            raise HTTPException(status_code=400, detail=f"JSON item {idx} must be an object.")
        q_raw = item.get("question")
        if not isinstance(q_raw, str) or not q_raw.strip():
            raise HTTPException(
                status_code=400,
                detail=f"JSON item {idx} has an empty or missing 'question'.",
            )
        r_raw = item.get("reference")
        ref = str(r_raw).strip() if r_raw is not None and str(r_raw).strip() else None
        samples.append(DatasetSampleCreate(question=q_raw.strip(), reference=ref))

    if not samples:
        raise HTTPException(status_code=400, detail="JSON file contains no samples.")
    return samples


def _get_dataset_or_404(conn, dataset_id: int):
    row = conn.execute(
        """
        SELECT d.*, COUNT(s.id) AS sample_count
        FROM datasets d
        LEFT JOIN dataset_samples s ON s.dataset_id = d.id
        WHERE d.id = ?
        GROUP BY d.id
        """,
        (dataset_id,),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail=f"Dataset {dataset_id} not found.")
    return row


@router.get("", response_model=list[DatasetSummary])
def list_datasets() -> list[DatasetSummary]:
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT d.*, COUNT(s.id) AS sample_count
            FROM datasets d
            LEFT JOIN dataset_samples s ON s.dataset_id = d.id
            GROUP BY d.id
            ORDER BY d.id DESC
            """
        ).fetchall()
    return [
        DatasetSummary(
            id=r["id"],
            name=r["name"],
            description=r["description"],
            sample_count=r["sample_count"],
            created_at=r["created_at"],
            updated_at=r["updated_at"],
        )
        for r in rows
    ]


@router.post("", response_model=DatasetDetail, status_code=201)
def create_dataset(payload: DatasetCreate) -> DatasetDetail:
    now = utc_now_iso()
    with get_connection() as conn:
        cur = conn.execute(
            "INSERT INTO datasets (name, description, created_at, updated_at) VALUES (?, ?, ?, ?)",
            (payload.name, payload.description.strip(), now, now),
        )
        dataset_id = cur.lastrowid
    return get_dataset(dataset_id)


@router.post("/upload", response_model=DatasetDetail, status_code=201)
async def upload_dataset(
    file: UploadFile = File(...),
    name: str = Form(""),
    description: str = Form(""),
) -> DatasetDetail:
    raw_bytes = await file.read()
    try:
        text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise HTTPException(status_code=400, detail="Uploaded file must be UTF-8 encoded.") from exc

    filename = (file.filename or "dataset").lower()
    if filename.endswith(".json"):
        samples = _parse_json_samples(text)
    elif filename.endswith(".csv"):
        samples = _parse_csv_samples(text)
    else:
        # Try JSON first if it starts with [ or {, else CSV
        stripped = text.lstrip()
        if stripped.startswith("[") or stripped.startswith("{"):
            samples = _parse_json_samples(text)
        else:
            samples = _parse_csv_samples(text)

    dataset_name = name.strip() or (file.filename or "Uploaded Dataset").rsplit(".", 1)[0]
    now = utc_now_iso()

    with get_connection() as conn:
        cur = conn.execute(
            "INSERT INTO datasets (name, description, created_at, updated_at) VALUES (?, ?, ?, ?)",
            (dataset_name, description.strip(), now, now),
        )
        dataset_id = cur.lastrowid
        conn.executemany(
            "INSERT INTO dataset_samples (dataset_id, question, reference, created_at) VALUES (?, ?, ?, ?)",
            [(dataset_id, s.question, s.reference, now) for s in samples],
        )

    return get_dataset(dataset_id)


@router.get("/{dataset_id}", response_model=DatasetDetail)
def get_dataset(dataset_id: int) -> DatasetDetail:
    with get_connection() as conn:
        ds = _get_dataset_or_404(conn, dataset_id)
        sample_rows = conn.execute(
            "SELECT * FROM dataset_samples WHERE dataset_id = ? ORDER BY id ASC",
            (dataset_id,),
        ).fetchall()

    return DatasetDetail(
        id=ds["id"],
        name=ds["name"],
        description=ds["description"],
        sample_count=ds["sample_count"],
        created_at=ds["created_at"],
        updated_at=ds["updated_at"],
        samples=[
            DatasetSampleResponse(
                id=s["id"],
                dataset_id=s["dataset_id"],
                question=s["question"],
                reference=s["reference"],
                created_at=s["created_at"],
            )
            for s in sample_rows
        ],
    )


@router.put("/{dataset_id}", response_model=DatasetDetail)
def update_dataset(dataset_id: int, payload: DatasetCreate) -> DatasetDetail:
    now = utc_now_iso()
    with get_connection() as conn:
        _get_dataset_or_404(conn, dataset_id)
        conn.execute(
            "UPDATE datasets SET name = ?, description = ?, updated_at = ? WHERE id = ?",
            (payload.name, payload.description.strip(), now, dataset_id),
        )
    return get_dataset(dataset_id)


@router.delete("/{dataset_id}")
def delete_dataset(dataset_id: int) -> dict[str, str]:
    with get_connection() as conn:
        _get_dataset_or_404(conn, dataset_id)
        conn.execute("DELETE FROM datasets WHERE id = ?", (dataset_id,))
    return {"status": "deleted"}


@router.post("/{dataset_id}/samples", response_model=DatasetSampleResponse, status_code=201)
def add_sample(dataset_id: int, payload: DatasetSampleCreate) -> DatasetSampleResponse:
    now = utc_now_iso()
    with get_connection() as conn:
        _get_dataset_or_404(conn, dataset_id)
        cur = conn.execute(
            "INSERT INTO dataset_samples (dataset_id, question, reference, created_at) VALUES (?, ?, ?, ?)",
            (dataset_id, payload.question, payload.reference, now),
        )
        conn.execute("UPDATE datasets SET updated_at = ? WHERE id = ?", (now, dataset_id))
        sample_id = cur.lastrowid
        row = conn.execute("SELECT * FROM dataset_samples WHERE id = ?", (sample_id,)).fetchone()
    return DatasetSampleResponse(
        id=row["id"],
        dataset_id=row["dataset_id"],
        question=row["question"],
        reference=row["reference"],
        created_at=row["created_at"],
    )


@router.put("/{dataset_id}/samples/{sample_id}", response_model=DatasetSampleResponse)
def update_sample(
    dataset_id: int, sample_id: int, payload: DatasetSampleCreate
) -> DatasetSampleResponse:
    now = utc_now_iso()
    with get_connection() as conn:
        _get_dataset_or_404(conn, dataset_id)
        existing = conn.execute(
            "SELECT id FROM dataset_samples WHERE id = ? AND dataset_id = ?",
            (sample_id, dataset_id),
        ).fetchone()
        if existing is None:
            raise HTTPException(status_code=404, detail=f"Sample {sample_id} not found.")
        conn.execute(
            "UPDATE dataset_samples SET question = ?, reference = ? WHERE id = ?",
            (payload.question, payload.reference, sample_id),
        )
        conn.execute("UPDATE datasets SET updated_at = ? WHERE id = ?", (now, dataset_id))
        row = conn.execute("SELECT * FROM dataset_samples WHERE id = ?", (sample_id,)).fetchone()
    return DatasetSampleResponse(
        id=row["id"],
        dataset_id=row["dataset_id"],
        question=row["question"],
        reference=row["reference"],
        created_at=row["created_at"],
    )


@router.delete("/{dataset_id}/samples/{sample_id}")
def delete_sample(dataset_id: int, sample_id: int) -> dict[str, str]:
    now = utc_now_iso()
    with get_connection() as conn:
        _get_dataset_or_404(conn, dataset_id)
        cur = conn.execute(
            "DELETE FROM dataset_samples WHERE id = ? AND dataset_id = ?",
            (sample_id, dataset_id),
        )
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail=f"Sample {sample_id} not found.")
        conn.execute("UPDATE datasets SET updated_at = ? WHERE id = ?", (now, dataset_id))
    return {"status": "deleted"}
