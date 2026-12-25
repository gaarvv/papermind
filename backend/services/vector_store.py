import shutil
import tempfile
import threading
import time
from pathlib import Path

import chromadb
from chromadb.config import Settings

from services.embeddings import embed, embed_one

WORKSPACE_TTL_SECONDS = 24 * 60 * 60
MAX_TOTAL_DOCUMENTS = 60
ADD_BATCH_SIZE = 64


class VectorStore:
    """Documents grouped into workspaces, one per browser.

    Every read and write names a workspace, so visitors never see each other's
    files. Everything is temporary: it lives in memory and a temp folder, and
    goes when the server restarts or the workspace falls idle.
    """

    def __init__(self):
        self._client = chromadb.EphemeralClient(settings=Settings(anonymized_telemetry=False))
        self._collection = self._client.get_or_create_collection(
            name="papermind",
            embedding_function=None,
            configuration={"hnsw": {"space": "cosine"}},
        )
        self._files = Path(tempfile.mkdtemp(prefix="papermind-"))
        self._lock = threading.RLock()
        self._workspaces: dict[str, dict[str, dict]] = {}  # workspace → doc_id → info
        self._last_used: dict[str, float] = {}

    # ── write ────────────────────────────────────────────────────────────────

    def add_document(
        self, workspace: str, doc_id: str, filename: str, content: bytes, chunks: list, pages: int
    ) -> dict:
        try:
            for i in range(0, len(chunks), ADD_BATCH_SIZE):
                batch = chunks[i : i + ADD_BATCH_SIZE]
                texts = [c["text"] for c in batch]
                self._collection.add(
                    ids=[c["id"] for c in batch],
                    embeddings=embed(texts),
                    documents=texts,
                    metadatas=[{**c["metadata"], "workspace": workspace} for c in batch],
                )
            self._path(doc_id).write_bytes(content)
        except Exception:
            self._erase(doc_id)
            raise

        info = {"doc_id": doc_id, "filename": filename, "pages": pages, "chunks": len(chunks)}
        with self._lock:
            self._workspaces.setdefault(workspace, {})[doc_id] = info
            self._last_used[workspace] = time.monotonic()
            self._evict(keep=workspace)
        return info

    def delete_document(self, workspace: str, doc_id: str) -> bool:
        with self._lock:
            info = self._workspaces.get(workspace, {}).pop(doc_id, None)
        if info is None:
            return False
        self._erase(doc_id)
        return True

    def reset(self, workspace: str):
        with self._lock:
            docs = self._workspaces.pop(workspace, {})
            self._last_used.pop(workspace, None)
        for doc_id in docs:
            self._erase(doc_id)

    def close(self):
        shutil.rmtree(self._files, ignore_errors=True)

    # ── read ─────────────────────────────────────────────────────────────────

    def search(self, workspace: str, query: str, k: int = 5) -> list[dict]:
        if not self.list_documents(workspace):
            return []
        results = self._collection.query(
            query_embeddings=[embed_one(query)],
            n_results=k,
            where={"workspace": workspace},
            include=["documents", "metadatas"],
        )
        return [
            {"text": text, "metadata": metadata}
            for text, metadata in zip(results["documents"][0], results["metadatas"][0])
        ]

    def list_documents(self, workspace: str) -> list[dict]:
        with self._lock:
            if workspace in self._workspaces:
                self._last_used[workspace] = time.monotonic()
            return list(self._workspaces.get(workspace, {}).values())

    def file_path(self, workspace: str, doc_id: str) -> str | None:
        with self._lock:
            known = doc_id in self._workspaces.get(workspace, {})
        path = self._path(doc_id)
        return str(path) if known and path.exists() else None

    # ── internals ────────────────────────────────────────────────────────────

    def _path(self, doc_id: str) -> Path:
        return self._files / f"{doc_id}.pdf"

    def _erase(self, doc_id: str):
        self._collection.delete(where={"doc_id": doc_id})
        self._path(doc_id).unlink(missing_ok=True)

    def _evict(self, keep: str):
        """Drop idle workspaces, then the least recently used while over capacity."""
        now = time.monotonic()
        for workspace in sorted(self._last_used, key=self._last_used.get):
            if workspace == keep:
                continue
            total = sum(len(docs) for docs in self._workspaces.values())
            idle = now - self._last_used[workspace] > WORKSPACE_TTL_SECONDS
            if idle or total > MAX_TOTAL_DOCUMENTS:
                self.reset(workspace)
