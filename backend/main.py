import logging
import os
import uuid
from contextlib import asynccontextmanager
from typing import Annotated, Literal

import uvicorn
from fastapi import Depends, FastAPI, File, Header, HTTPException, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from services import rag_chain
from services.pdf_processor import PDFError, extract_and_chunk, locate_text, render_page
from services.vector_store import VectorStore

MAX_FILE_MB = 20
MAX_PAGES = 300
MAX_DOCUMENTS = 10
HISTORY_MESSAGES = 6
HISTORY_CHARS = 1500

logger = logging.getLogger("papermind")
store = VectorStore()


@asynccontextmanager
async def lifespan(_: FastAPI):
    if not rag_chain.is_configured():
        logger.warning("GROQ_API_KEY is not set. Uploads will work, but questions will fail.")
    yield
    store.close()


app = FastAPI(title="PaperMind API", version="2.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in os.environ.get("ALLOWED_ORIGINS", "*").split(",") if o.strip()],
    allow_methods=["*"],
    allow_headers=["*"],
)


def workspace_id(
    x_workspace_id: Annotated[str, Header(pattern=r"^[A-Za-z0-9-]{16,64}$")],
) -> str:
    """The random ID each browser sends. It is what keeps one visitor's files from another's."""
    return x_workspace_id


Workspace = Annotated[str, Depends(workspace_id)]


class Message(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class QueryRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    history: list[Message] = []  # earlier turns, oldest first


class Box(BaseModel):
    x: float
    y: float
    w: float
    h: float


class Source(BaseModel):
    number: int
    doc_id: str
    filename: str
    page: int
    text: str
    boxes: list[Box]


class QueryResponse(BaseModel):
    answer: str
    sources: list[Source]


# Endpoints are plain `def` on purpose: parsing, embedding and the Groq call all
# block, so FastAPI runs them in worker threads and the server stays responsive.


@app.get("/")
@app.get("/health")
def health():
    # Render sets RENDER_GIT_COMMIT, so this shows which commit is live.
    commit = os.environ.get("RENDER_GIT_COMMIT", "")[:7] or None
    return {"status": "ok", "llm_configured": rag_chain.is_configured(), "commit": commit}


@app.post("/upload")
def upload_pdfs(workspace: Workspace, files: Annotated[list[UploadFile], File()]):
    if len(store.list_documents(workspace)) + len(files) > MAX_DOCUMENTS:
        raise HTTPException(409, f"You can have {MAX_DOCUMENTS} documents at a time. Remove one first.")

    # Read everything before storing anything, so a bad file can't leave half an upload behind.
    parsed = []
    for file in files:
        name = file.filename or "document.pdf"
        if not name.lower().endswith(".pdf"):
            raise HTTPException(400, f"{name} is not a PDF.")
        limit = MAX_FILE_MB * 1024 * 1024
        content = file.file.read(limit + 1)
        if len(content) > limit:
            raise HTTPException(413, f"{name} is larger than {MAX_FILE_MB} MB.")
        doc_id = uuid.uuid4().hex
        try:
            chunks, pages = extract_and_chunk(content, name, doc_id, MAX_PAGES)
        except PDFError as e:
            raise HTTPException(422, str(e)) from e
        parsed.append((doc_id, name, content, chunks, pages))

    return {"uploaded": [store.add_document(workspace, *document) for document in parsed]}


@app.get("/documents")
def list_documents(workspace: Workspace):
    return {"documents": store.list_documents(workspace)}


@app.delete("/documents/{doc_id}")
def delete_document(workspace: Workspace, doc_id: str):
    if not store.delete_document(workspace, doc_id):
        raise HTTPException(404, "That document is no longer here.")
    return {"message": f"Deleted {doc_id}"}


@app.get("/documents/{doc_id}/pages/{page}", response_class=Response)
def page_image(workspace: Workspace, doc_id: str, page: int):
    path = store.file_path(workspace, doc_id)
    if path is None:
        raise HTTPException(404, "That document is no longer here.")
    image = render_page(path, page)
    if image is None:
        raise HTTPException(404, "That page doesn't exist.")
    return Response(image, media_type="image/png", headers={"Cache-Control": "private, max-age=3600"})


@app.post("/query", response_model=QueryResponse)
def query(workspace: Workspace, req: QueryRequest):
    question = req.question.strip()
    if not question:
        raise HTTPException(400, "Type a question first.")
    if not store.list_documents(workspace):
        raise HTTPException(409, "There are no documents to search. Add a PDF first.")

    history = [
        {"role": m.role, "content": m.content[:HISTORY_CHARS]} for m in req.history[-HISTORY_MESSAGES:]
    ]
    chunks = store.search(workspace, rag_chain.standalone_question(question, history))
    try:
        answer, cited = rag_chain.get_answer(question, chunks, history)
    except rag_chain.LLMError as e:
        raise HTTPException(e.status, str(e)) from e

    return QueryResponse(
        answer=answer,
        sources=[_source(workspace, n, chunks[i]) for n, i in enumerate(cited, start=1)],
    )


def _source(workspace: str, number: int, chunk: dict) -> Source:
    meta = chunk["metadata"]
    path = store.file_path(workspace, meta["doc_id"])
    return Source(
        number=number,
        doc_id=meta["doc_id"],
        filename=meta["filename"],
        page=meta["page"],
        text=chunk["text"],
        boxes=locate_text(path, meta["page"], chunk["text"]) if path else [],
    )


@app.delete("/reset")
def reset_workspace(workspace: Workspace):
    store.reset(workspace)
    return {"message": "All documents cleared"}


if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
