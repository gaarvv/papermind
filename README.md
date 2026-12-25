# PaperMind

Ask questions across your PDFs and see the exact lines each answer comes from, highlighted on the original page.

## How it works

1. **Read** – PyMuPDF extracts each page's text, which is split into ~500-character passages (`services/pdf_processor.py`).
2. **Index** – each passage becomes a vector with all-MiniLM-L6-v2 on ONNX Runtime, stored in Chroma (`services/embeddings.py`, `services/vector_store.py`).
3. **Retrieve** – a follow-up is first rewritten to stand alone, so "why is that?" has something to match. The question is then embedded the same way, and the five closest passages are fetched.
4. **Answer** – a model on Groq answers from those passages only, citing them by number (`services/rag_chain.py`).
5. **Show** – each cited passage is located on its page, and the browser draws highlights over the rendered page.

Each browser sends a random workspace ID, and every read and write is scoped to it, so visitors can't see each other's files. Files are temporary: they go after a day without use, or when the server restarts.

## Run it locally

You need Python 3.11, Node 20.19 or newer, and a free [Groq API key](https://console.groq.com).

```bash
cd backend
python3.11 -m venv venv
source venv/bin/activate    # Windows: venv\Scripts\activate
pip install -r requirements-dev.txt
cp .env.example .env    # then add your GROQ_API_KEY
uvicorn main:app --reload
```

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173.

## API

Every request except `/health` needs an `X-Workspace-Id` header: 16 to 64 letters, digits or hyphens.

| Endpoint | What it does |
|---|---|
| `POST /upload` | Adds one or more PDFs |
| `GET /documents` | Lists your documents |
| `DELETE /documents/{doc_id}` | Removes one document |
| `GET /documents/{doc_id}/pages/{page}` | Returns a page as an image |
| `POST /query` | Answers a `question`, with optional `history`, and returns the passages it cites |
| `DELETE /reset` | Removes all your documents |
| `GET /health` | Says whether the server is up and has a Groq key |

## Test

```bash
cd backend && python -m pytest
```

The tests go through the HTTP API with the real embedding model. Only Groq's replies are faked, so they need no key.

```bash
cd frontend && npm test
```

GitHub runs both on every push (`.github/workflows/ci.yml`).

## Good to know

- Follow-ups use the last three answers. Each one costs an extra short Groq call.
- It finds passages rather than reading whole documents, so specific questions work better than "summarise this".
- Scanned PDFs need OCR first.
- `requirements.txt` is generated. Edit `requirements.in`, then run the command at the top of `requirements.txt`.

## Deployment

See [DEPLOYMENT.md](DEPLOYMENT.md). Earlier versions were deployed from separate copies, [papermind-frontend](https://github.com/gaarvv/papermind-frontend) and [papermind-backend](https://github.com/gaarvv/papermind-backend). Changes here don't reach a site that still deploys from those.
