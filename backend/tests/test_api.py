import groq
import httpx
import pytest

from services.answering import AnswerError
from tests.conftest import make_pdf

OTHER = {"X-Session-Id": "session-bbbbbbbbbbbb"}
WARRANTY = make_pdf(
    "The warranty period is twenty four months from the date of purchase.",
    "Returns must be sent to the Leeds warehouse within thirty days.",
)


def test_health_needs_no_session(client):
    assert client.get("/health", headers={"X-Session-Id": ""}).json() == {"status": "ok"}


@pytest.mark.parametrize("bad", ["", "short", "spaces are not allowed here", "x" * 200])
def test_rejects_bad_session_id(client, bad):
    assert client.get("/documents", headers={"X-Session-Id": bad}).status_code == 400


def test_upload_list_delete(client, upload):
    res = upload(("warranty.pdf", WARRANTY))
    assert res.status_code == 200
    doc = res.json()["uploaded"][0]
    assert (doc["filename"], doc["pages"]) == ("warranty.pdf", 2)
    assert client.get("/documents").json()["documents"] == [doc]
    assert client.delete(f"/documents/{doc['doc_id']}").status_code == 204
    assert client.get("/documents").json()["documents"] == []
    assert client.delete(f"/documents/{doc['doc_id']}").status_code == 404


def test_one_bad_file_does_not_block_the_good_one(upload):
    body = upload(("notes.txt", b"hi"), ("warranty.pdf", WARRANTY), ("junk.pdf", b"junk")).json()
    assert [d["filename"] for d in body["uploaded"]] == ["warranty.pdf"]
    assert [f["filename"] for f in body["failed"]] == ["notes.txt", "junk.pdf"]


@pytest.mark.parametrize("data,words", [
    (b"", "empty"),
    (b"junk", "not a valid PDF"),
    (make_pdf(""), "no selectable text"),
    (make_pdf("secret text that is long enough", password="pw"), "password"),
    (b"%PDF" + b"0" * (1024 * 1024 + 1), "1 MB"),
])
def test_upload_failures_say_why(upload, data, words):
    res = upload(("x.pdf", data))
    assert res.status_code == 422
    assert words in res.json()["detail"]


def test_document_limit(client, upload):
    body = upload(*[(f"{i}.pdf", WARRANTY) for i in range(4)]).json()
    assert len(body["uploaded"]) == 3
    assert "3 documents" in body["failed"][0]["error"]


def test_too_long_document(upload):
    res = upload(("long.pdf", make_pdf(*["word and more words here. " * 150] * 15)))
    assert res.status_code == 422
    assert "too long" in res.json()["detail"]


def test_query_returns_cited_passage(client, upload):
    upload(("warranty.pdf", WARRANTY))
    body = client.post("/query", json={"question": "How long is the warranty period?"}).json()
    assert body["answer"] == "The warranty lasts 24 months [1]."
    assert len(body["sources"]) == 1
    source = body["sources"][0]
    assert (source["id"], source["filename"], source["page"]) == (1, "warranty.pdf", 1)
    assert "twenty four months" in source["text"]


def test_sessions_are_isolated(client, upload, llm):
    doc = upload(("warranty.pdf", WARRANTY)).json()["uploaded"][0]
    assert client.get("/documents", headers=OTHER).json()["documents"] == []
    assert client.delete(f"/documents/{doc['doc_id']}", headers=OTHER).status_code == 404
    assert client.post("/query", json={"question": "warranty?"}, headers=OTHER).status_code == 409
    upload(("other.pdf", make_pdf("Bananas are yellow and grow in warm countries.")), headers=OTHER)
    client.post("/query", json={"question": "How long is the warranty period?"}, headers=OTHER)
    assert "twenty four months" not in str(llm.calls[-1])


def test_deleted_document_is_not_searched(client, upload, llm):
    doc = upload(("warranty.pdf", WARRANTY)).json()["uploaded"][0]
    upload(("fruit.pdf", make_pdf("Bananas are yellow and grow in warm countries.")))
    client.delete(f"/documents/{doc['doc_id']}")
    client.post("/query", json={"question": "warranty period"})
    assert "twenty four months" not in str(llm.calls[-1])


@pytest.mark.parametrize("question", ["", "   ", "x" * 2001])
def test_rejects_bad_question(client, upload, question):
    upload(("warranty.pdf", WARRANTY))
    assert client.post("/query", json={"question": question}).status_code == 422


def test_reset_route_is_gone(client):
    assert client.delete("/reset").status_code == 404


def test_answer_error_reaches_the_user(client, upload, llm):
    upload(("warranty.pdf", WARRANTY))
    llm.replies = [AnswerError(429, "Busy")]
    res = client.post("/query", json={"question": "warranty?"})
    assert (res.status_code, res.json()["detail"]) == (429, "Busy")


def test_cors_allows_the_session_header(client):
    res = client.options("/documents", headers={
        "Origin": "https://example.com",
        "Access-Control-Request-Method": "GET",
        "Access-Control-Request-Headers": "x-session-id",
    })
    assert res.status_code == 200
    assert "x-session-id" in res.headers["access-control-allow-headers"].lower()


def test_groq_failures_become_readable_errors(monkeypatch):
    from services import answering
    from services.config import Settings
    request = httpx.Request("POST", "https://groq.test")

    def failing(exc):
        class Completions:
            def create(self, **kwargs):
                raise exc
        client = type("C", (), {"chat": type("X", (), {"completions": Completions()})()})()
        monkeypatch.setattr(answering, "Groq", lambda **k: client)
        return answering.GroqLLM(Settings(groq_api_key="k"))

    def status(code, cls):
        return cls("x", response=httpx.Response(code, request=request), body=None)

    for exc, code in [
        (status(429, groq.RateLimitError), 429),
        (status(404, groq.NotFoundError), 502),
        (groq.APITimeoutError(request=request), 504),
        (groq.APIConnectionError(request=request), 502),
    ]:
        with pytest.raises(AnswerError) as caught:
            failing(exc)([], 10)
        assert caught.value.status == code

    with pytest.raises(AnswerError) as caught:
        answering.GroqLLM(Settings(groq_api_key=""))([], 10)
    assert caught.value.status == 503
