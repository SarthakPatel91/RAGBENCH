import json
from pathlib import Path

from fastapi import APIRouter, File, HTTPException, UploadFile

from app.config import BACKEND_DIR
from app.database import get_connection, utc_now_iso
from app.models import (
    RagConfigBase,
    RagConfigResponse,
    TestConnectionRequest,
    TestConnectionResponse,
)
from app.rag_client import call_rag_api

router = APIRouter(prefix="/api/config", tags=["config"])
UPLOADS_DIR = BACKEND_DIR / "uploads"


def load_saved_config() -> RagConfigResponse:
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM rag_config WHERE id = 1").fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="RAG configuration not found.")
    return RagConfigResponse(
        endpoint_url=row["endpoint_url"],
        http_method=row["http_method"],
        headers=json.loads(row["headers_json"] or "{}"),
        auth_type=row["auth_type"],
        auth_token=row["auth_token"],
        api_key_header=row["api_key_header"],
        body_template=row["body_template"],
        answer_path=row["answer_path"],
        contexts_path=row["contexts_path"],
        timeout_seconds=row["timeout_seconds"],
        request_mode=row["request_mode"],
        pdf_field_name=row["pdf_field_name"],
        question_field_name=row["question_field_name"],
        pdf_file_path=row["pdf_file_path"],
        pdf_filename=row["pdf_filename"],
        response_type=row["response_type"],
        updated_at=row["updated_at"],
    )


@router.get("", response_model=RagConfigResponse)
def get_config() -> RagConfigResponse:
    return load_saved_config()


@router.put("", response_model=RagConfigResponse)
def update_config(payload: RagConfigBase) -> RagConfigResponse:
    now = utc_now_iso()
    existing = load_saved_config()
    pdf_file_path = payload.pdf_file_path or existing.pdf_file_path
    pdf_filename = payload.pdf_filename or existing.pdf_filename
    with get_connection() as conn:
        conn.execute(
            """
            UPDATE rag_config
            SET endpoint_url = ?,
                http_method = ?,
                headers_json = ?,
                auth_type = ?,
                auth_token = ?,
                api_key_header = ?,
                body_template = ?,
                answer_path = ?,
                contexts_path = ?,
                timeout_seconds = ?,
                request_mode = ?,
                pdf_field_name = ?,
                question_field_name = ?,
                pdf_file_path = ?,
                pdf_filename = ?,
                response_type = ?,
                updated_at = ?
            WHERE id = 1
            """,
            (
                payload.endpoint_url,
                payload.http_method,
                json.dumps(payload.headers),
                payload.auth_type,
                payload.auth_token,
                payload.api_key_header,
                payload.body_template,
                payload.answer_path,
                payload.contexts_path,
                payload.timeout_seconds,
                payload.request_mode,
                payload.pdf_field_name,
                payload.question_field_name,
                pdf_file_path,
                pdf_filename,
                payload.response_type,
                now,
            ),
        )
    return load_saved_config()


@router.post("/upload-pdf", response_model=RagConfigResponse)
async def upload_pdf(file: UploadFile = File(...)) -> RagConfigResponse:
    filename = file.filename or "document.pdf"
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only .pdf files are supported.")
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded PDF file is empty.")

    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    safe_name = Path(filename).name
    dest = UPLOADS_DIR / safe_name
    dest.write_bytes(content)

    with get_connection() as conn:
        conn.execute(
            """
            UPDATE rag_config
            SET pdf_file_path = ?, pdf_filename = ?, updated_at = ?
            WHERE id = 1
            """,
            (str(dest), safe_name, utc_now_iso()),
        )
    return load_saved_config()


@router.post("/test", response_model=TestConnectionResponse)
async def test_connection(payload: TestConnectionRequest) -> TestConnectionResponse:
    if payload.config is not None:
        cfg = payload.config
        if not cfg.pdf_file_path:
            saved = load_saved_config()
            cfg = cfg.model_copy(
                update={
                    "pdf_file_path": saved.pdf_file_path,
                    "pdf_filename": saved.pdf_filename,
                }
            )
    else:
        cfg = load_saved_config()
    result = await call_rag_api(cfg, payload.question)
    return TestConnectionResponse(
        success=result.success,
        status_code=result.status_code,
        latency_ms=result.latency_ms,
        raw_response=result.raw_response,
        extracted_answer=result.answer,
        extracted_contexts=result.contexts,
        error=result.error,
    )
