import asyncio
import csv
import io
import json

from fastapi import APIRouter, BackgroundTasks, HTTPException, Query
from fastapi.responses import Response

from app.database import get_connection, utc_now_iso
from app.evaluator import build_ragas_models, evaluate_sample
from app.models import RunCreateRequest, RunSampleResult, RunSummary
from app.rag_client import call_rag_api
from app.routes.config_routes import load_saved_config
from app.tips import ImprovementTip, generate_tips

router = APIRouter(prefix="/api/runs", tags=["runs"])


def _row_to_run_summary(row) -> RunSummary:
    return RunSummary(
        id=row["id"],
        dataset_id=row["dataset_id"],
        dataset_name=row["dataset_name"],
        status=row["status"],
        metrics=json.loads(row["metrics_json"]),
        total_samples=row["total_samples"],
        completed_samples=row["completed_samples"],
        avg_faithfulness=row["avg_faithfulness"],
        avg_answer_relevancy=row["avg_answer_relevancy"],
        avg_context_precision=row["avg_context_precision"],
        avg_context_recall=row["avg_context_recall"],
        avg_latency_ms=row["avg_latency_ms"],
        error_count=row["error_count"],
        error_message=row["error_message"],
        created_at=row["created_at"],
        completed_at=row["completed_at"],
    )


def _row_to_run_sample(row) -> RunSampleResult:
    return RunSampleResult(
        id=row["id"],
        run_id=row["run_id"],
        sample_id=row["sample_id"],
        question=row["question"],
        reference=row["reference"],
        answer=row["answer"],
        contexts=json.loads(row["contexts_json"] or "[]"),
        faithfulness=row["faithfulness"],
        faithfulness_note=row["faithfulness_note"],
        answer_relevancy=row["answer_relevancy"],
        answer_relevancy_note=row["answer_relevancy_note"],
        context_precision=row["context_precision"],
        context_precision_note=row["context_precision_note"],
        context_recall=row["context_recall"],
        context_recall_note=row["context_recall_note"],
        latency_ms=row["latency_ms"],
        error=row["error"],
    )


def _avg(values: list[float | None]) -> float | None:
    nums = [v for v in values if v is not None]
    if not nums:
        return None
    return round(sum(nums) / len(nums), 4)


async def execute_run(run_id: int) -> None:
    try:
        with get_connection() as conn:
            run_row = conn.execute("SELECT * FROM runs WHERE id = ?", (run_id,)).fetchone()
            if run_row is None:
                return
            conn.execute("UPDATE runs SET status = 'running' WHERE id = ?", (run_id,))
            sample_rows = conn.execute(
                "SELECT * FROM dataset_samples WHERE dataset_id = ? ORDER BY id ASC",
                (run_row["dataset_id"],),
            ).fetchall()

        selected_metrics: list[str] = json.loads(run_row["metrics_json"])
        cfg = load_saved_config()
        ragas_llm, ragas_embeddings = build_ragas_models()

        completed = 0
        error_count = 0
        progress_lock = asyncio.Lock()
        semaphore = asyncio.Semaphore(3)

        async def _process_sample(sample) -> None:
            nonlocal completed, error_count
            async with semaphore:
                rag_res = await call_rag_api(cfg, sample["question"])

                if not rag_res.success:
                    async with progress_lock:
                        error_count += 1
                        completed += 1
                        with get_connection() as conn:
                            conn.execute(
                                """
                                INSERT INTO run_samples (
                                    run_id, sample_id, question, reference, answer, contexts_json,
                                    latency_ms, error
                                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                                """,
                                (
                                    run_id,
                                    sample["id"],
                                    sample["question"],
                                    sample["reference"],
                                    rag_res.answer,
                                    json.dumps(rag_res.contexts or []),
                                    rag_res.latency_ms,
                                    rag_res.error,
                                ),
                            )
                            conn.execute(
                                "UPDATE runs SET completed_samples = ?, error_count = ? WHERE id = ?",
                                (completed, error_count, run_id),
                            )
                    return

                try:
                    eval_out = await evaluate_sample(
                        question=sample["question"],
                        answer=rag_res.answer or "",
                        contexts=rag_res.contexts or [],
                        reference=sample["reference"],
                        selected_metrics=selected_metrics,
                        ragas_llm=ragas_llm,
                        ragas_embeddings=ragas_embeddings,
                    )
                    sample_error = None
                except Exception as exc:
                    eval_out = None
                    sample_error = f"RAGAS evaluation failed: {exc}"

                async with progress_lock:
                    if sample_error is not None:
                        error_count += 1
                    completed += 1
                    with get_connection() as conn:
                        conn.execute(
                            """
                            INSERT INTO run_samples (
                                run_id, sample_id, question, reference, answer, contexts_json,
                                faithfulness, faithfulness_note,
                                answer_relevancy, answer_relevancy_note,
                                context_precision, context_precision_note,
                                context_recall, context_recall_note,
                                latency_ms, error
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """,
                            (
                                run_id,
                                sample["id"],
                                sample["question"],
                                sample["reference"],
                                rag_res.answer,
                                json.dumps(rag_res.contexts or []),
                                eval_out.scores.get("faithfulness") if eval_out else None,
                                eval_out.notes.get("faithfulness") if eval_out else None,
                                eval_out.scores.get("answer_relevancy") if eval_out else None,
                                eval_out.notes.get("answer_relevancy") if eval_out else None,
                                eval_out.scores.get("context_precision") if eval_out else None,
                                eval_out.notes.get("context_precision") if eval_out else None,
                                eval_out.scores.get("context_recall") if eval_out else None,
                                eval_out.notes.get("context_recall") if eval_out else None,
                                rag_res.latency_ms,
                                sample_error,
                            ),
                        )
                        conn.execute(
                            "UPDATE runs SET completed_samples = ?, error_count = ? WHERE id = ?",
                            (completed, error_count, run_id),
                        )

        await asyncio.gather(*[_process_sample(sample) for sample in sample_rows])

        with get_connection() as conn:
            results = conn.execute(
                "SELECT * FROM run_samples WHERE run_id = ?", (run_id,)
            ).fetchall()
            avg_faith = _avg([r["faithfulness"] for r in results])
            avg_rel = _avg([r["answer_relevancy"] for r in results])
            avg_prec = _avg([r["context_precision"] for r in results])
            avg_rec = _avg([r["context_recall"] for r in results])
            avg_lat = _avg([r["latency_ms"] for r in results])

            conn.execute(
                """
                UPDATE runs
                SET status = 'completed',
                    avg_faithfulness = ?,
                    avg_answer_relevancy = ?,
                    avg_context_precision = ?,
                    avg_context_recall = ?,
                    avg_latency_ms = ?,
                    completed_at = ?
                WHERE id = ?
                """,
                (avg_faith, avg_rel, avg_prec, avg_rec, avg_lat, utc_now_iso(), run_id),
            )
    except Exception as exc:
        with get_connection() as conn:
            conn.execute(
                """
                UPDATE runs
                SET status = 'failed', error_message = ?, completed_at = ?
                WHERE id = ?
                """,
                (str(exc), utc_now_iso(), run_id),
            )


@router.get("", response_model=list[RunSummary])
def list_runs() -> list[RunSummary]:
    with get_connection() as conn:
        rows = conn.execute("SELECT * FROM runs ORDER BY id DESC").fetchall()
    return [_row_to_run_summary(r) for r in rows]


@router.post("", response_model=RunSummary, status_code=201)
def create_run(payload: RunCreateRequest, background_tasks: BackgroundTasks) -> RunSummary:
    with get_connection() as conn:
        ds = conn.execute("SELECT * FROM datasets WHERE id = ?", (payload.dataset_id,)).fetchone()
        if ds is None:
            raise HTTPException(status_code=404, detail=f"Dataset {payload.dataset_id} not found.")
        count_row = conn.execute(
            "SELECT COUNT(*) AS cnt FROM dataset_samples WHERE dataset_id = ?",
            (payload.dataset_id,),
        ).fetchone()
        total = count_row["cnt"]
        if total == 0:
            raise HTTPException(
                status_code=400, detail="Dataset has no questions. Add questions before running."
            )

        now = utc_now_iso()
        cur = conn.execute(
            """
            INSERT INTO runs (
                dataset_id, dataset_name, status, metrics_json, total_samples,
                completed_samples, error_count, created_at
            ) VALUES (?, ?, 'pending', ?, ?, 0, 0, ?)
            """,
            (ds["id"], ds["name"], json.dumps(payload.metrics), total, now),
        )
        run_id = cur.lastrowid
        row = conn.execute("SELECT * FROM runs WHERE id = ?", (run_id,)).fetchone()

    background_tasks.add_task(execute_run, run_id)
    return _row_to_run_summary(row)


@router.get("/{run_id}", response_model=RunSummary)
def get_run(run_id: int) -> RunSummary:
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM runs WHERE id = ?", (run_id,)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail=f"Run {run_id} not found.")
    return _row_to_run_summary(row)


@router.get("/{run_id}/results", response_model=list[RunSampleResult])
def get_run_results(run_id: int) -> list[RunSampleResult]:
    with get_connection() as conn:
        run_row = conn.execute("SELECT id FROM runs WHERE id = ?", (run_id,)).fetchone()
        if run_row is None:
            raise HTTPException(status_code=404, detail=f"Run {run_id} not found.")
        rows = conn.execute(
            "SELECT * FROM run_samples WHERE run_id = ? ORDER BY id ASC", (run_id,)
        ).fetchall()
    return [_row_to_run_sample(r) for r in rows]


@router.get("/{run_id}/tips", response_model=list[ImprovementTip])
def get_run_tips(run_id: int) -> list[ImprovementTip]:
    run = get_run(run_id)
    averages = {
        "faithfulness": run.avg_faithfulness,
        "answer_relevancy": run.avg_answer_relevancy,
        "context_precision": run.avg_context_precision,
        "context_recall": run.avg_context_recall,
    }
    return generate_tips(averages)


@router.get("/{run_id}/export")
def export_run_results(
    run_id: int,
    format: str = Query("json", pattern="^(csv|json)$"),
):
    run = get_run(run_id)
    results = get_run_results(run_id)

    if format == "json":
        payload = {
            "run": run.model_dump(),
            "results": [r.model_dump() for r in results],
        }
        return Response(
            content=json.dumps(payload, indent=2),
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="run_{run_id}_results.json"'},
        )

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "question",
            "answer",
            "contexts",
            "reference",
            "faithfulness",
            "faithfulness_note",
            "answer_relevancy",
            "answer_relevancy_note",
            "context_precision",
            "context_precision_note",
            "context_recall",
            "context_recall_note",
            "latency_ms",
            "error",
        ]
    )
    for r in results:
        writer.writerow(
            [
                r.question,
                r.answer or "",
                json.dumps(r.contexts),
                r.reference or "",
                r.faithfulness if r.faithfulness is not None else "",
                r.faithfulness_note or "",
                r.answer_relevancy if r.answer_relevancy is not None else "",
                r.answer_relevancy_note or "",
                r.context_precision if r.context_precision is not None else "",
                r.context_precision_note or "",
                r.context_recall if r.context_recall is not None else "",
                r.context_recall_note or "",
                r.latency_ms if r.latency_ms is not None else "",
                r.error or "",
            ]
        )

    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="run_{run_id}_results.csv"'},
    )
