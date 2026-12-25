import hashlib
import math
import re

import pymupdf
import pytest
from fastapi.testclient import TestClient

from main import create_app
from services.config import Settings
from services.session_store import SessionStore


def fake_embed(texts):
    """Bag-of-words vectors: texts that share words land close together."""
    vectors = []
    for text in texts:
        v = [0.0] * 256
        for word in re.findall(r"[a-z]+", text.lower()):
            v[int(hashlib.md5(word.encode()).hexdigest(), 16) % 256] += 1.0
        norm = math.sqrt(sum(x * x for x in v)) or 1.0
        vectors.append([x / norm for x in v])
    return vectors


class FakeLLM:
    """Stands in for Groq. Replies are used in order; calls are recorded."""

    def __init__(self):
        self.replies = ["The warranty lasts 24 months [1]."]
        self.calls = []

    def __call__(self, messages, max_tokens):
        self.calls.append(messages)
        reply = self.replies.pop(0) if len(self.replies) > 1 else self.replies[0]
        if isinstance(reply, Exception):
            raise reply
        return reply


def make_pdf(*pages, password=None):
    doc = pymupdf.open()
    for text in pages:
        page = doc.new_page()
        page.insert_textbox(pymupdf.Rect(50, 50, 550, 800), text, fontsize=9)
    if password:
        return doc.tobytes(encryption=pymupdf.PDF_ENCRYPT_AES_256, user_pw=password, owner_pw=password)
    return doc.tobytes()


@pytest.fixture
def settings():
    return Settings(max_file_mb=1, max_documents=3, max_chunks_per_document=40, warm_up=False)


@pytest.fixture
def llm():
    return FakeLLM()


@pytest.fixture
def client(settings, llm):
    app = create_app(settings, SessionStore(settings, fake_embed), llm)
    return TestClient(app, headers={"X-Session-Id": "session-aaaaaaaaaaaa"})


@pytest.fixture
def upload(client):
    def _upload(*files, headers=None):
        parts = [("files", (name, data, "application/pdf")) for name, data in files]
        return client.post("/upload", files=parts, headers=headers)
    return _upload
