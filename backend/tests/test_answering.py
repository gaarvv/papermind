from services.answering import AnswerError, answer_question, normalise_citations, standalone_question
from tests.conftest import FakeLLM

CHUNKS = [
    {"text": "Alpha fact.", "doc_id": "d1", "filename": "a.pdf", "page": 1},
    {"text": "Beta fact.", "doc_id": "d2", "filename": "b.pdf", "page": 7},
]
HISTORY = [
    {"role": "user", "content": "What is the warranty?"},
    {"role": "assistant", "content": "24 months [1]."},
]


def test_citations_are_normalised():
    assert normalise_citations("A [1, 2]. B 【1】. C 【2†L3】. D [9].", 2) == ("A [1][2]. B [1]. C [2]. D.", [1, 2])


def test_text_that_is_not_a_citation_is_left_alone():
    assert normalise_citations("Set x[0] and see [note] in [2024].", 2)[0].startswith("Set x[0] and see [note]")


def test_only_cited_sources_are_returned():
    llm = FakeLLM()
    llm.replies = ["Beta [2]."]
    answer, sources = answer_question(llm, "Beta?", CHUNKS, [])
    assert answer == "Beta [2]."
    assert [(s["id"], s["filename"]) for s in sources] == [(2, "b.pdf")]


def test_uncited_answer_has_no_sources():
    llm = FakeLLM()
    llm.replies = ["I couldn't find that in your documents."]
    assert answer_question(llm, "Gamma?", CHUNKS, [])[1] == []


def test_first_question_skips_the_rewrite():
    llm = FakeLLM()
    assert standalone_question(llm, "And returns?", []) == "And returns?"
    assert llm.calls == []


def test_follow_up_is_rewritten():
    llm = FakeLLM()
    llm.replies = ['"What is the returns policy?"']
    assert standalone_question(llm, "And returns?", HISTORY) == "What is the returns policy?"


def test_failed_rewrite_falls_back_to_the_question():
    llm = FakeLLM()
    llm.replies = [AnswerError(429, "Busy")]
    assert standalone_question(llm, "And returns?", HISTORY) == "And returns?"
