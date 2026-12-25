# PaperMind

Upload PDFs, ask questions about them, and open the exact passage behind every answer.

![An answer with its cited passage open beside it](docs/screenshot.png)

**Live app:** https://papermind-frontend-orpin.vercel.app
(the server sleeps when unused, so the first visit can take about a minute)

## How it works

```mermaid
flowchart LR
  subgraph Upload
    A[PDF] --> B[PyMuPDF<br>text per page] --> C[Overlapping<br>900-character chunks] --> D[MiniLM<br>vectors]
  end
  D --> E[(Chroma collection<br>one per session)]
  subgraph Question
    Q[Question] --> R[Rewrite follow-ups<br>to stand alone] --> S[MiniLM<br>vector]
  end
  S --> E --> T[Top 5 chunks,<br>numbered] --> U[LLM on Groq] --> V[Answer with<br>checked citations]
```

This is retrieval-augmented generation (RAG): the model only sees the passages
that best match the question, and has to say which ones it used.

| Part | Built with | Where |
|------|-----------|-------|
| Frontend | React, Vite | `frontend/` |
| API | FastAPI | `backend/main.py` |
| PDF text and chunks | PyMuPDF, LangChain text splitter | `backend/services/pdf_processor.py` |
| Embeddings | all-MiniLM-L6-v2 on ONNX Runtime | `backend/services/embeddings.py` |
| Search and sessions | ChromaDB, in memory | `backend/services/session_store.py` |
| Answers and citations | Groq, `openai/gpt-oss-20b` | `backend/services/answering.py` |

## Decisions worth knowing

**ONNX Runtime instead of PyTorch.** The first version loaded MiniLM through
sentence-transformers and was killed by Render's 512 MB limit whenever someone
uploaded a file. The same model on ONNX Runtime peaked at 365 MB in a local test
with four 90-page PDFs uploading at once. Two settings mattered most: turning off
ONNX Runtime's memory arena, and embedding one chunk at a time without padding.

**The model cites numbers, not filenames.** Excerpts go in as `[1]` to `[5]`, and
the server maps the numbers back to real passages. The model cannot invent a
filename or page, and numbers that match nothing are removed. It can still cite
the wrong passage, which is why every citation opens its source text.

**One collection per visitor.** Each browser makes a random session ID, and each
session gets its own Chroma collection. A single shared collection with a filter
would leak documents the first time a query forgot the filter.

**Follow-ups are rewritten before searching.** "What about the second one?" matches
nothing by itself. A short extra model call turns it into a full question. If that
call fails, the original question is used.

## Limits

- Documents live in memory. They disappear after two hours without use, or when the server restarts or sleeps.
- Scanned PDFs do not work, because there is no OCR.
- Each visitor can have 5 documents, up to 10 MB and about 400 chunks each.
- The session ID is the only protection. There are no accounts, so do not upload confidential files.
- There is no rate limit per visitor. Heavy use runs into Groq's quota, and the app says so.
- Answer quality has not been measured. An evaluation set would be the next thing to add.

## Run it locally

You need Python 3.11, Node 22 and a free [Groq API key](https://console.groq.com).

```bash
cd backend
python3.11 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env    # then put your Groq key in .env
uvicorn main:app --reload
```

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. The API's interactive docs are at http://localhost:8000/docs.

Run the tests with `pytest` in `backend/` and `npm test` in `frontend/`. No Groq key is
needed. The first backend run downloads the embedding model (80 MB).

To update Python packages, edit `requirements.in`, regenerate `requirements.txt` with the
command at the top of that file, and run the tests. Version pins there have reasons noted beside them.

## Deploy

**Backend on Render.** Choose New, then Blueprint, and select this repository. `render.yaml`
holds the settings, and Render asks for `GROQ_API_KEY`.

**Frontend on Vercel.** Import this repository and set Root Directory to `frontend`. Set
`VITE_API_URL` to the Render address if it differs from the one in `frontend/.env.production`.

Set `ALLOWED_ORIGINS` on Render to your Vercel address to stop other sites from calling the API.
All backend settings are listed in `backend/.env.example`.

If Groq retires the model, set `GROQ_MODEL` on Render to a current one from
[Groq's model list](https://console.groq.com/docs/models). No code change is needed.

More background: [design notes](docs/design.md).
