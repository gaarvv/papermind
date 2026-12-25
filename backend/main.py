import logging
import threading
from contextlib import asynccontextmanager
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, File, Header, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, StringConstraints

from services.answering import LLM, AnswerError, GroqLLM, answer_question, standalone_question
from services.config import Settings
from services.embeddings import embed
from services.pdf_processor import PdfError, extract_chunks
from services.session_store import DocumentLimitError, SessionStore

logging.basicConfig(level=logging.INFO)

HISTORY_MESSAGES = 6
HISTORY_CHARS = 1500


class Message(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class QueryRequest(BaseModel):
    question: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]
    history: list[Message] = []


class Document(BaseModel):
    doc_id: str
    filename: str
    pages: int


class FailedFile(BaseModel):
    filename: str
    error: str


class UploadResponse(BaseModel):
    uploaded: list[Document]
    failed: list[FailedFile]


class DocumentsResponse(BaseModel):
    documents: list[Document]


class Source(BaseModel):
    id: int
    doc_id: str
    filename: str
    page: int
    text: str


class QueryResponse(BaseModel):
    answer: str
    sources: list[Source]


def session_id(x_session_id: Annotated[str, Header()] = "") -> str:
    """The ID is a random secret made by the browser. Knowing it grants access."""
    if not (16 <= len(x_session_id) <= 64 and x_session_id.replace("-", "").isalnum()):
        raise HTTPException(400, "Missing or invalid X-Session-Id header.")
    return x_session_id


SessionId = Annotated[str, Depends(session_id)]


def create_app(settings: Settings, store: SessionStore, llm: LLM) -> FastAPI:
    @asynccontextmanager
    async def lifespan(_: FastAPI):
        if settings.warm_up:
            threading.Thread(target=embed, args=(["warm up"],), daemon=True).start()
        yield

    app = FastAPI(title="PaperMind API", version="2.0.0", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[o.strip() for o in settings.allowed_origins.split(",")],
        allow_methods=["GET", "POST", "DELETE"],
        allow_headers=["Content-Type", "X-Session-Id"],
    )

    @app.exception_handler(AnswerError)
    async def on_answer_error(_: Request, exc: AnswerError):
        return JSONResponse({"detail": exc.message}, status_code=exc.status)

    # Routes are plain `def` on purpose. PDF parsing and embedding block, and
    # FastAPI runs plain functions in worker threads, so /health stays responsive.

    @app.get("/health")
    def health():
        return {"status": "ok"}

    @app.post("/upload", response_model=UploadResponse)
    def upload(session: SessionId, files: Annotated[list[UploadFile], File()]):
        uploaded, failed = [], []
        for file in files:
            name = file.filename or "Untitled"
            try:
                uploaded.append(_ingest(session, name, file))
            except (PdfError, DocumentLimitError) as exc:
                failed.append({"filename": name, "error": str(exc)})
        if not uploaded:
            raise HTTPException(422, " ".join(f"{f['filename']}: {f['error']}" for f in failed))
        return {"uploaded": uploaded, "failed": failed}

    def _ingest(session: str, name: str, file: UploadFile) -> dict:
        if not name.lower().endswith(".pdf"):
            raise PdfError("Only PDF files are supported.")
        store.check_room(session)  # before the slow work
        limit = settings.max_file_mb * 1024 * 1024
        content = file.file.read(limit + 1)
        if len(content) > limit:
            raise PdfError(f"This file is larger than {settings.max_file_mb} MB.")
        pages, chunks = extract_chunks(content, settings.max_chunks_per_document)
        return store.add(session, name, pages, chunks)

    @app.get("/documents", response_model=DocumentsResponse)
    def list_documents(session: SessionId):
        return {"documents": store.documents(session)}

    @app.delete("/documents/{doc_id}", status_code=204)
    def delete_document(doc_id: str, session: SessionId):
        if not store.delete(session, doc_id):
            raise HTTPException(404, "That document no longer exists.")

    @app.post("/query", response_model=QueryResponse)
    def query(body: QueryRequest, session: SessionId):
        if not store.documents(session):
            raise HTTPException(409, "There are no documents to search. Upload a PDF first.")
        history = [
            {"role": m.role, "content": m.content[:HISTORY_CHARS]}
            for m in body.history[-HISTORY_MESSAGES:]
        ]
        search_text = standalone_question(llm, body.question, history)
        chunks = store.search(session, search_text)
        answer, sources = answer_question(llm, body.question, chunks, history)
        return {"answer": answer, "sources": sources}

    return app


_settings = Settings.from_env()
app = create_app(_settings, SessionStore(_settings, embed), GroqLLM(_settings))
