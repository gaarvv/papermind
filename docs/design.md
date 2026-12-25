# PaperMind: design and build plan

Goal: a visitor can upload PDFs, ask questions, and check every answer against
the passage it came from, on free hosting, without seeing anyone else's files.

## Decisions

| Area | Choice | Alternatives and why not |
|------|--------|--------------------------|
| Repository | One repo, `backend/` and `frontend/` | Two repos drifted apart and split one project's story in half |
| Embeddings | MiniLM-L6-v2 through ONNX Runtime | The same model through PyTorch exceeds Render's 512 MB. A hosted embedding API adds a second key and provider |
| Isolation | Random session ID per browser, one Chroma collection per session | Accounts are heavy for a demo. One shared collection filtered by session makes a leak one forgotten filter away |
| Storage | In memory | A hosted database would keep files across restarts, but a demo does not need that. The UI says files are temporary |
| Citations | Excerpts are numbered, the model cites `[n]`, the server returns the cited passages | Asking the model for filenames and pages lets it invent them |
| Follow-ups | A short LLM call rewrites the question to stand alone before search | Searching for "what about the second one?" finds nothing useful |

Not included: accounts, scanned PDFs (OCR), permanent storage.

## API

Every route except `/health` needs an `X-Session-Id` header.

| Route | Purpose |
|-------|---------|
| `GET /health` | Liveness. The frontend also uses it to wake a sleeping server |
| `POST /upload` | Multipart `files`. Returns `uploaded` and `failed` lists, or 422 if none worked |
| `GET /documents` | This session's documents |
| `DELETE /documents/{doc_id}` | 404 if the session does not own it |
| `POST /query` | `question` and recent `history`. Returns `answer` and `sources`; 409 if the session has no documents |

## Build order

1. Backend: config, PDF extraction, embeddings, session store, answering, routes. Tests first, with fake embeddings and a fake LLM.
2. Measure the real server's memory against the 512 MB limit.
3. Frontend: API client and session, server wake-up, uploads, chat, source panel, mobile layout. Component tests.
4. Run both together in a real browser.
5. CI, hosting config, READMEs.
