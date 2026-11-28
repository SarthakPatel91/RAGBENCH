from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.database import get_connection, init_db, utc_now_iso
from app.routes.config_routes import router as config_router
from app.routes.dataset_routes import router as dataset_router
from app.routes.run_routes import router as run_router


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    with get_connection() as conn:
        conn.execute(
            """
            UPDATE runs
            SET status = 'failed',
                error_message = 'Interrupted by server restart.',
                completed_at = ?
            WHERE status IN ('pending', 'running')
            """,
            (utc_now_iso(),),
        )
    yield


app = FastAPI(title="RAGBENCH", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(config_router)
app.include_router(dataset_router)
app.include_router(run_router)


@app.get("/api/health")
def health():
    return {"status": "ok"}


FRONTEND_DIST = Path(__file__).resolve().parent.parent.parent / "frontend" / "dist"
if FRONTEND_DIST.exists():
    app.mount("/assets", StaticFiles(directory=str(FRONTEND_DIST / "assets")), name="assets")

    @app.get("/{full_path:path}")
    def serve_frontend(full_path: str):
        candidate = FRONTEND_DIST / full_path
        if full_path and candidate.is_file():
            return FileResponse(str(candidate))
        return FileResponse(str(FRONTEND_DIST / "index.html"))
