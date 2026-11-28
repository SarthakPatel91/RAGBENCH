# RAGBENCH

A lightweight, single-server RAG (Retrieval-Augmented Generation) evaluation workbench powered by **FastAPI**, **SQLite**, official **RAGAS**, **Google Gemini** (`langchain-google-genai`), and **React + Vite + Tailwind CSS**.

Test any HTTP RAG API (JSON or `multipart/form-data` with PDF uploads), score responses across core RAGAS metrics, inspect per-question contexts, and track improvements across runs—all served from a single port.

---

## Pipeline Overview

![RAGBENCH — End-to-End RAG Evaluation Pipeline](docs/pipeline.jpg)

---

## Features

- **Flexible RAG Connection**:
  - Supports **JSON** (`POST`/`GET`, custom headers, Bearer token or API Key, `{{question}}` body template) and **Multipart PDF Upload** (`multipart/form-data` with configurable PDF and question field names).
  - Supports **JSON** and **Plain Text** RAG responses with dot/wildcard JSON path extraction (e.g., `data.chunks[*].text`).
  - Built-in **Test Connection** panel with raw response preview and automatic retries on transient failures.
- **Dataset Management**:
  - Upload **CSV** or **JSON** datasets (`question` required, `reference` optional) or create and edit samples directly in the UI.
- **Official RAGAS + Gemini Evaluation**:
  - Evaluates **Faithfulness**, **Answer Relevancy**, **Context Precision**, and **Context Recall**.
  - Runs asynchronously in the background with live progress polling (`pending` → `running` → `completed` / `failed`).
  - Cleanly marks reference-dependent metrics as `N/A – reference missing` when ground-truth references aren't provided.
- **Results, Diagnostics & Export**:
  - Summary KPI cards, metric bar chart, and per-question breakdown with expandable retrieved contexts.
  - Low-score (`< 0.5`) highlighting/filtering, rule-based improvement hypotheses, and **CSV / JSON** export.
- **Run History**:
  - Compare past evaluation runs and track metric trends over time.
- **Single-Server Deployment**:
  - FastAPI serves both the REST API (`/api/*`) and the compiled React frontend (`frontend/dist/`), so only one process is needed.

---

## Tech Stack

| Layer | Stack |
|---|---|
| **Backend** | Python 3.11+, FastAPI, Uvicorn, SQLite, httpx |
| **Evaluation** | RAGAS (`0.4.4`), Google Gemini (`langchain-google-genai`) |
| **Frontend** | React, TypeScript, Vite, Tailwind CSS, Recharts, Lucide Icons |

---

## Project Structure

```text
rag-tester/
├── backend/
│   ├── app/
│   │   ├── routes/          # Config, dataset, and evaluation run API routes
│   │   ├── config.py        # Environment & Gemini model settings
│   │   ├── database.py      # SQLite schema & connection helpers
│   │   ├── evaluator.py     # RAGAS + Gemini evaluation pipeline
│   │   ├── json_path.py     # Dot/wildcard JSON path extractor
│   │   ├── main.py          # FastAPI app + static frontend serving
│   │   ├── models.py        # Pydantic request/response schemas
│   │   ├── rag_client.py    # HTTP client for target RAG APIs (JSON & PDF)
│   │   └── tips.py          # Rule-based improvement hypotheses
│   ├── tests/               # Pytest suite
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/      # Shared layout & navigation
│   │   ├── pages/           # Connection, Datasets, Evaluate, Results, History
│   │   ├── api.ts           # Typed API client
│   │   └── types.ts
│   └── package.json
├── .env.example
└── README.md
```

---

## Setup

### 1. Environment Variables

Copy `.env.example` to `.env` in the project root:

```bash
cp .env.example .env
```

Edit `.env` and add your Gemini API key:

```env
GEMINI_API_KEY=your-actual-gemini-api-key
```

Optional overrides in `.env`:

```env
GEMINI_LLM_MODEL=gemini-3.1-flash-lite
GEMINI_EMBEDDING_MODEL=models/gemini-embedding-2
DATABASE_PATH=./rag_tester.db
```

### 2. Backend Setup (Python 3.11+)

```bash
cd backend
python -m venv .venv

# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt
```

> **Note (Windows + Python 3.14):** `ragas==0.4.4` lists `scikit-network` in its metadata, which does not publish a Windows `cp314` wheel. RAGBENCH's metrics do not require `scikit-network`. If `pip install -r requirements.txt` tries to compile it without Visual C++ Build Tools, install the dependencies and then run `pip install ragas==0.4.4 --no-deps`.

### 3. Build the Frontend

FastAPI serves the built static assets from `frontend/dist/`:

```bash
cd frontend
npm install
npm run build
```

---

## Running RAGBENCH

Start the single server from `backend/`:

```bash
cd backend
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Open **http://127.0.0.1:8000** in your browser. Both the UI and API (`/api/*`, `/docs`) run on port `8000`.

---

## Connecting Your RAG API

### JSON Mode
Suppose your RAG endpoint is `POST http://localhost:9000/api/chat` returning:

```json
{
  "data": {
    "reply": "FastAPI is a modern Python web framework.",
    "chunks": [
      { "text": "FastAPI is a fast web framework for building APIs with Python." },
      { "text": "It uses Pydantic for validation." }
    ]
  }
}
```

In the **Connection** tab:
1. **Method**: `POST`
2. **Endpoint URL**: `http://localhost:9000/api/chat`
3. **Request Mode**: `JSON`
4. **Request Body Template**:
   ```json
   {
     "query": "{{question}}"
   }
   ```
5. **Answer JSON Path**: `data.reply`
6. **Contexts JSON Path**: `data.chunks[*].text`
7. Click **Save Configuration** and run a **Test** query.

### Multipart PDF Mode
If your RAG API accepts a PDF file + question via `multipart/form-data`, switch **Request Mode** to **Multipart (PDF + Question)**, upload your PDF, set the form field names, and test the connection.

---

## Running Tests

From `backend/`:

```bash
pytest -v
```
