from services.config import Settings
from services.session_store import SessionStore
from tests.conftest import fake_embed

CHUNK = [{"text": "hello world", "page": 1}]


def test_idle_sessions_expire():
    now = [0.0]
    store = SessionStore(Settings(session_ttl_minutes=60), fake_embed, clock=lambda: now[0])
    store.add("a", "a.pdf", 1, CHUNK)
    now[0] = 59 * 60
    assert len(store.documents("a")) == 1  # using it resets the timer
    now[0] = 118 * 60
    assert len(store.documents("a")) == 1
    now[0] = 179 * 60
    assert store.documents("a") == []


def test_oldest_session_goes_when_full():
    now = [0.0]
    store = SessionStore(Settings(max_sessions=2), fake_embed, clock=lambda: now[0])
    for t, sid in enumerate(["a", "b", "c"]):
        now[0] = float(t)
        store.add(sid, "x.pdf", 1, CHUNK)
    assert [len(store.documents(s)) for s in "abc"] == [0, 1, 1]


def test_search_never_crosses_sessions():
    store = SessionStore(Settings(), fake_embed)
    store.add("a", "a.pdf", 1, [{"text": "secret alpha", "page": 1}])
    store.add("b", "b.pdf", 1, [{"text": "public beta", "page": 1}])
    assert [c["filename"] for c in store.search("b", "secret alpha")] == ["b.pdf"]


def test_reading_does_not_create_a_session():
    store = SessionStore(Settings(max_sessions=1), fake_embed)
    store.add("a", "a.pdf", 1, CHUNK)
    store.documents("stranger")
    assert len(store.documents("a")) == 1
