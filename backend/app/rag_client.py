import asyncio
import json
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from urllib.parse import urlencode

import httpx

from app.json_path import JsonPathError, extract_answer, extract_contexts
from app.models import RagConfigBase


@dataclass
class RagCallResult:
    success: bool
    status_code: int | None
    latency_ms: float
    raw_response: Any = None
    answer: str | None = None
    contexts: list[str] | None = None
    error: str | None = None


def _build_headers(config: RagConfigBase) -> dict[str, str]:
    headers = dict(config.headers)
    if config.auth_type == "bearer" and config.auth_token.strip():
        headers["Authorization"] = f"Bearer {config.auth_token.strip()}"
    elif config.auth_type == "api_key" and config.auth_token.strip():
        header_name = config.api_key_header.strip() or "X-API-Key"
        headers[header_name] = config.auth_token.strip()
    return headers


def _render_body(template: str, question: str) -> tuple[Any, bool]:
    """Substitute {{question}} safely into the request body template.

    Returns (payload, is_json).
    """
    escaped_inner = json.dumps(question)[1:-1]
    rendered = template.replace("{{question}}", escaped_inner)
    try:
        parsed = json.loads(rendered)
        return parsed, True
    except json.JSONDecodeError:
        return template.replace("{{question}}", question), False


async def call_rag_api(
    config: RagConfigBase,
    question: str,
    max_retries: int = 2,
) -> RagCallResult:
    headers = _build_headers(config)
    timeout = httpx.Timeout(config.timeout_seconds)

    last_error = "Unknown error"
    last_status: int | None = None
    last_raw: Any = None
    start_time = time.perf_counter()

    for attempt in range(max_retries + 1):
        attempt_start = time.perf_counter()
        try:
            async with httpx.AsyncClient(timeout=timeout) as client:
                if config.http_method == "GET":
                    if "{{question}}" in config.endpoint_url:
                        url = config.endpoint_url.replace("{{question}}", question)
                        resp = await client.get(url, headers=headers)
                    else:
                        sep = "&" if "?" in config.endpoint_url else "?"
                        url = f"{config.endpoint_url}{sep}{urlencode({'question': question})}"
                        resp = await client.get(url, headers=headers)
                elif config.request_mode == "multipart":
                    pdf_path = Path(config.pdf_file_path) if config.pdf_file_path else None
                    if not pdf_path or not pdf_path.is_file():
                        return RagCallResult(
                            success=False,
                            status_code=None,
                            latency_ms=0.0,
                            error="No PDF uploaded. Upload a PDF in the Connection tab first.",
                        )
                    pdf_bytes = pdf_path.read_bytes()
                    pdf_field = config.pdf_field_name.strip() or "pdf"
                    q_field = config.question_field_name.strip() or "question"
                    filename = config.pdf_filename or pdf_path.name
                    resp = await client.post(
                        config.endpoint_url,
                        headers=headers,
                        data={q_field: question},
                        files={pdf_field: (filename, pdf_bytes, "application/pdf")},
                    )
                else:
                    payload, is_json = _render_body(config.body_template, question)
                    if is_json:
                        resp = await client.post(config.endpoint_url, headers=headers, json=payload)
                    else:
                        resp = await client.post(config.endpoint_url, headers=headers, content=payload)

            latency_ms = round((time.perf_counter() - attempt_start) * 1000, 2)
            last_status = resp.status_code

            try:
                raw_json = resp.json()
                last_raw = raw_json
            except Exception:
                raw_json = None
                last_raw = resp.text

            if resp.status_code in (429, 500, 502, 503, 504) and attempt < max_retries:
                last_error = f"HTTP {resp.status_code}: {resp.text[:300]}"
                await asyncio.sleep(0.5 * (attempt + 1))
                continue

            if resp.status_code >= 400:
                return RagCallResult(
                    success=False,
                    status_code=resp.status_code,
                    latency_ms=latency_ms,
                    raw_response=last_raw,
                    error=f"RAG API returned HTTP {resp.status_code}: {resp.text[:300]}",
                )

            if config.response_type == "text":
                text_answer = resp.text.strip()
                if not text_answer:
                    return RagCallResult(
                        success=False,
                        status_code=resp.status_code,
                        latency_ms=latency_ms,
                        raw_response=last_raw,
                        error="RAG API returned an empty plain-text response.",
                    )
                return RagCallResult(
                    success=True,
                    status_code=resp.status_code,
                    latency_ms=latency_ms,
                    raw_response=last_raw,
                    answer=text_answer,
                    contexts=[],
                )

            if raw_json is None:
                return RagCallResult(
                    success=False,
                    status_code=resp.status_code,
                    latency_ms=latency_ms,
                    raw_response=last_raw,
                    error="RAG API response is not valid JSON.",
                )

            try:
                answer = extract_answer(raw_json, config.answer_path)
            except JsonPathError as exc:
                return RagCallResult(
                    success=False,
                    status_code=resp.status_code,
                    latency_ms=latency_ms,
                    raw_response=raw_json,
                    error=f"Answer extraction failed: {exc}",
                )

            try:
                contexts = extract_contexts(raw_json, config.contexts_path)
            except JsonPathError as exc:
                return RagCallResult(
                    success=False,
                    status_code=resp.status_code,
                    latency_ms=latency_ms,
                    raw_response=raw_json,
                    answer=answer,
                    error=f"Contexts extraction failed: {exc}",
                )

            return RagCallResult(
                success=True,
                status_code=resp.status_code,
                latency_ms=latency_ms,
                raw_response=raw_json,
                answer=answer,
                contexts=contexts,
            )

        except (httpx.TimeoutException, httpx.ConnectError, httpx.RemoteProtocolError) as exc:
            last_error = f"{type(exc).__name__}: {exc}"
            if attempt < max_retries:
                await asyncio.sleep(0.5 * (attempt + 1))
                continue
        except Exception as exc:
            last_error = f"{type(exc).__name__}: {exc}"
            break

    total_latency = round((time.perf_counter() - start_time) * 1000, 2)
    return RagCallResult(
        success=False,
        status_code=last_status,
        latency_ms=total_latency,
        raw_response=last_raw,
        error=last_error,
    )
