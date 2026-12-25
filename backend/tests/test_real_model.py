"""Runs the real embedding model, because fakes cannot catch a broken dependency."""
from services.embeddings import embed


def test_similar_meanings_are_closer_than_unrelated_ones():
    texts = ["How long is the guarantee?", "The warranty lasts two years.", "Bananas are yellow."]
    question, warranty, fruit = embed(texts)

    def similarity(a, b):
        return sum(x * y for x, y in zip(a, b))

    assert len(question) == 384
    assert similarity(question, warranty) > similarity(question, fruit) + 0.2
