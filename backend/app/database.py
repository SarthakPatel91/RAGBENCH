import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator

from app.config import get_settings


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def get_db_path() -> str:
    return get_settings().database_path


@contextmanager
def get_connection(db_path: str | None = None) -> Iterator[sqlite3.Connection]:
    path = db_path or get_db_path()
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db(db_path: str | None = None) -> None:
    with get_connection(db_path) as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS rag_config (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                endpoint_url TEXT NOT NULL,
                http_method TEXT NOT NULL DEFAULT 'POST',
                headers_json TEXT NOT NULL DEFAULT '{}',
                auth_type TEXT NOT NULL DEFAULT 'none',
                auth_token TEXT NOT NULL DEFAULT '',
                api_key_header TEXT NOT NULL DEFAULT 'X-API-Key',
                body_template TEXT NOT NULL DEFAULT '{"question": "{{question}}"}',
                answer_path TEXT NOT NULL DEFAULT 'answer',
                contexts_path TEXT NOT NULL DEFAULT 'contexts',
                timeout_seconds REAL NOT NULL DEFAULT 30.0,
                request_mode TEXT NOT NULL DEFAULT 'json',
                pdf_field_name TEXT NOT NULL DEFAULT 'pdf',
                question_field_name TEXT NOT NULL DEFAULT 'question',
                pdf_file_path TEXT NOT NULL DEFAULT '',
                pdf_filename TEXT NOT NULL DEFAULT '',
                response_type TEXT NOT NULL DEFAULT 'json',
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS datasets (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS dataset_samples (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                dataset_id INTEGER NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
                question TEXT NOT NULL,
                reference TEXT,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS runs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                dataset_id INTEGER NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
                dataset_name TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'pending',
                metrics_json TEXT NOT NULL,
                total_samples INTEGER NOT NULL DEFAULT 0,
                completed_samples INTEGER NOT NULL DEFAULT 0,
                avg_faithfulness REAL,
                avg_answer_relevancy REAL,
                avg_context_precision REAL,
                avg_context_recall REAL,
                avg_latency_ms REAL,
                error_count INTEGER NOT NULL DEFAULT 0,
                error_message TEXT,
                created_at TEXT NOT NULL,
                completed_at TEXT
            );

            CREATE TABLE IF NOT EXISTS run_samples (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                run_id INTEGER NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
                sample_id INTEGER,
                question TEXT NOT NULL,
                reference TEXT,
                answer TEXT,
                contexts_json TEXT,
                faithfulness REAL,
                faithfulness_note TEXT,
                answer_relevancy REAL,
                answer_relevancy_note TEXT,
                context_precision REAL,
                context_precision_note TEXT,
                context_recall REAL,
                context_recall_note TEXT,
                latency_ms REAL,
                error TEXT
            );
            """
        )

        existing = conn.execute("SELECT id FROM rag_config WHERE id = 1").fetchone()
        if existing is None:
            conn.execute(
                """
                INSERT INTO rag_config (
                    id, endpoint_url, http_method, headers_json, auth_type,
                    auth_token, api_key_header, body_template, answer_path,
                    contexts_path, timeout_seconds, updated_at
                ) VALUES (
                    1, 'http://localhost:8080/query', 'POST', '{}', 'none',
                    '', 'X-API-Key', '{"question": "{{question}}"}', 'answer',
                    'contexts', 30.0, ?
                )
                """,
                (utc_now_iso(),),
            )
        else:
            cols = {
                row["name"]
                for row in conn.execute("PRAGMA table_info(rag_config)").fetchall()
            }
            migrations = [
                ("request_mode", "TEXT NOT NULL DEFAULT 'json'"),
                ("pdf_field_name", "TEXT NOT NULL DEFAULT 'pdf'"),
                ("question_field_name", "TEXT NOT NULL DEFAULT 'question'"),
                ("pdf_file_path", "TEXT NOT NULL DEFAULT ''"),
                ("pdf_filename", "TEXT NOT NULL DEFAULT ''"),
                ("response_type", "TEXT NOT NULL DEFAULT 'json'"),
            ]
            for col_name, col_def in migrations:
                if col_name not in cols:
                    conn.execute(f"ALTER TABLE rag_config ADD COLUMN {col_name} {col_def}")

        # Mark any runs left in pending/running from a previous server process as failed
        conn.execute(
            """
            UPDATE runs
            SET status = 'failed',
                error_message = 'Server restarted while evaluation was in progress. Please start a new run.',
                completed_at = ?
            WHERE status IN ('pending', 'running')
            """,
            (utc_now_iso(),),
        )
