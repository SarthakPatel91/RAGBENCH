# RAG Tester

A lightweight, single-user local RAG evaluation tool built with FastAPI, SQLite, official `ragas`, Gemini (`langchain-google-genai`), and React + Vite + Tailwind CSS.

## Features
- **Connection Config**: Configure any HTTP RAG API (`POST`/`GET`, custom headers, Bearer token or API key, `{{question}}` body template, JSON paths for answer & contexts), with a live **Test Connection** panel and automatic retries (2 retries) on transient failures.
- **Datasets**: Upload CSV or JSON (`question` required, `reference` optional), or add/edit/delete questions manually across multiple saved datasets.
- **Background Evaluation Runs**: Runs asynchronously via FastAPI `BackgroundTasks` with progress polling (`pending` -> `running` -> `completed` / `failed`).
- **Official RAGAS + Gemini**: Evaluates **Faithfulness**, **Answer Relevancy**, **Context Precision**, and **Context Recall**. Missing references cleanly mark reference-dependent metrics as `N/A – reference missing` without fabricating scores.
- **Results, Export & Tips**: Summary cards, bar chart, per-question table with expandable contexts, low-score (`< 0.5`) highlighting and filtering, CSV/JSON export, and rule-based improvement hypotheses.
- **Run History**: Past runs table and metric trend line chart.

---

## Setup

### 1. Environment Variables
Copy `.env.example` to `.env` inside `rag-tester/`:

```bash
cp .env.example .env
```

Edit `rag-tester/.env` and set your Gemini API key:

```env
GEMINI_API_KEY=your-actual-gemini-api-key
```

### 2. Backend Setup (Python 3.11+)
```bash
cd rag-tester/backend
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt
```

> **Note (Windows + Python 3.14):** `ragas==0.4.4` lists `scikit-network` in its metadata, which does not publish a Windows cp314 wheel. The evaluation metrics used by RAG Tester do not require `scikit-network`. If `pip install -r requirements.txt` tries to compile `scikit-network` on Windows without Visual C++ Build Tools, install `ragas==0.4.4` with `--no-deps` after installing the rest of `requirements.txt`.

### 3. Frontend Build
The FastAPI server serves the built frontend (`frontend/dist/`) so the entire app runs with a single command:

```bash
cd rag-tester/frontend
npm install
npm run build
```

---

## How to Run

### Start RAG Tester (UI + API in one command)
From `rag-tester/backend`:

```bash
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Open **http://127.0.0.1:8000** in your browser.

---

## Pointing RAG Tester at Your Own RAG API

Suppose your RAG service exposes `POST http://localhost:9000/api/chat` and returns:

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
3. **Auth Type**: Select `Bearer Token` or `API Key Header` if required
4. **Request Body Template**:
   ```json
   {
     "query": "{{question}}"
   }
   ```
5. **Answer JSON Path**: `data.reply`
6. **Contexts JSON Path**: `data.chunks[*].text`
7. Click **Save Configuration** and **Test** to verify the raw response and extracted fields.

---

## Running Tests

From `rag-tester/backend`:

```bash
pytest -v
```
