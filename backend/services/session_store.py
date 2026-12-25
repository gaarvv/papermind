"""Keeps each visitor's documents in memory, separate from everyone else's.

Every session has its own Chroma collection. The alternative, one shared
collection filtered by session ID, would leak documents if a single query
forgot the filter.
"""
import threading
import time
import uuid
from dataclasses import dataclass, field
from typing import Callable

import chromadb
from chromadb.config import Settings as ChromaSettings

from services.config import Settings


class DocumentLimitError(ValueError):
    pass


@dataclass
class _Session:
    collection: chromadb.Collection
    last_used: float
    documents: dict[str, dict] = field(default_factory=dict)


class SessionStore:
    def __init__(
        self,
        settings: Settings,
        embed: Callable[[list[str]], list[list[float]]],
        clock: Callable[[], float] = time.monotonic,
    ):
        self._settings = settings
        self._embed = embed
        self._clock = clock
        self._client = chromadb.EphemeralClient(ChromaSettings(anonymized_telemetry=False))
        self._sessions: dict[str, _Session] = {}
        self._lock = threading.RLock()

    def documents(self, session_id: str) -> list[dict]:
        with self._lock:
            session = self._get(session_id)
            return list(session.documents.values()) if session else []

    def check_room(self, session_id: str) -> None:
        if len(self.documents(session_id)) >= self._settings.max_documents:
            raise DocumentLimitError(
                f"You can have {self._settings.max_documents} documents at a time. Remove one first."
            )

    def add(self, session_id: str, filename: str, pages: int, chunks: list[dict]) -> dict:
        self.check_room(session_id)
        # Embedding is slow, so it happens before taking the lock.
        vectors = self._embed([c["text"] for c in chunks])
        doc = {"doc_id": uuid.uuid4().hex, "filename": filename, "pages": pages}
        with self._lock:
            self.check_room(session_id)  # another upload may have finished meanwhile
            session = self._get(session_id) or self._create(session_id)
            session.collection.add(
                ids=[f"{doc['doc_id']}-{i}" for i in range(len(chunks))],
                embeddings=vectors,
                documents=[c["text"] for c in chunks],
                metadatas=[
                    {"doc_id": doc["doc_id"], "filename": filename, "page": c["page"]} for c in chunks
                ],
            )
            session.documents[doc["doc_id"]] = doc
        return doc

    def delete(self, session_id: str, doc_id: str) -> bool:
        with self._lock:
            session = self._get(session_id)
            if not session or doc_id not in session.documents:
                return False
            session.collection.delete(where={"doc_id": doc_id})
            del session.documents[doc_id]
            return True

    def search(self, session_id: str, question: str, k: int = 5) -> list[dict]:
        vector = self._embed([question])[0]
        with self._lock:
            session = self._get(session_id)
            count = session.collection.count() if session else 0
            if count == 0:
                return []
            found = session.collection.query(
                query_embeddings=[vector],
                n_results=min(k, count),
                include=["documents", "metadatas"],
            )
        return [
            {"text": text, **meta}
            for text, meta in zip(found["documents"][0], found["metadatas"][0])
        ]

    # Callers of the methods below hold the lock.

    def _get(self, session_id: str) -> _Session | None:
        now = self._clock()
        ttl = self._settings.session_ttl_minutes * 60
        for sid in [s for s, v in self._sessions.items() if now - v.last_used > ttl]:
            self._drop(sid)
        session = self._sessions.get(session_id)
        if session:
            session.last_used = now
        return session

    def _create(self, session_id: str) -> _Session:
        while len(self._sessions) >= self._settings.max_sessions:
            self._drop(min(self._sessions, key=lambda s: self._sessions[s].last_used))
        collection = self._client.create_collection(
            name=f"s-{uuid.uuid4().hex}", metadata={"hnsw:space": "cosine"}
        )
        session = _Session(collection, self._clock())
        self._sessions[session_id] = session
        return session

    def _drop(self, session_id: str) -> None:
        self._client.delete_collection(self._sessions.pop(session_id).collection.name)
