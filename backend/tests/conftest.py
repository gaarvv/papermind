import sys
from pathlib import Path

import pymupdf
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402

ALICE = {"X-Workspace-Id": "alice-0000000000000000"}
BOB = {"X-Workspace-Id": "bob-000000000000000000"}

CATS = "Cats sleep for around fifteen hours a day.\nThey are most active at dawn and dusk."
VOLCANO = "Basalt lava erupts at roughly 1100 degrees Celsius.\nIt flows easily because it is low in silica."


def make_pdf(*pages: str, rotation: int = 0, **save_options) -> bytes:
    doc = pymupdf.open()
    for text in pages:
        page = doc.new_page()
        page.insert_text((72, 100), text)
        page.set_rotation(rotation)
    return doc.tobytes(**save_options)


@pytest.fixture(scope="session")
def app_client():
    with TestClient(main.app) as c:
        yield c


@pytest.fixture
def client(app_client):
    yield app_client
    for headers in (ALICE, BOB):
        app_client.delete("/reset", headers=headers)


@pytest.fixture
def upload(client):
    def _upload(content: bytes, name="paper.pdf", headers=ALICE):
        return client.post("/upload", headers=headers, files=[("files", (name, content, "application/pdf"))])

    return _upload
