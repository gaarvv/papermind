"""Reads a PDF and splits its text into overlapping chunks."""
import threading

import pymupdf
from langchain_text_splitters import RecursiveCharacterTextSplitter

# MiniLM reads at most 256 tokens, roughly 1000 characters. Longer chunks
# would be cut off silently, and much shorter ones lose their context.
_splitter = RecursiveCharacterTextSplitter(
    chunk_size=900,
    chunk_overlap=150,
    separators=["\n\n", "\n", ". ", " ", ""],
)
MIN_CHUNK_CHARS = 30  # skips stray page numbers and headers

_lock = threading.Lock()  # PyMuPDF does not support use from several threads at once


class PdfError(ValueError):
    """The PDF cannot be used. The message is shown to the user."""


def extract_chunks(content: bytes, max_chunks: int) -> tuple[int, list[dict]]:
    """Return (page count, [{"text", "page"}, ...])."""
    if not content:
        raise PdfError("This file is empty.")
    with _lock:
        try:
            return _extract(content, max_chunks)
        finally:
            pymupdf.TOOLS.store_shrink(100)  # free MuPDF's cache of fonts and images


def _extract(content: bytes, max_chunks: int) -> tuple[int, list[dict]]:
    try:
        doc = pymupdf.open(stream=content, filetype="pdf")
    except Exception as exc:
        raise PdfError("This is not a valid PDF, or it is damaged.") from exc

    with doc:
        if doc.needs_pass:
            raise PdfError("This PDF needs a password. Remove the password and upload it again.")

        chunks = []
        for number, page in enumerate(doc, start=1):
            # Splitting page by page means every chunk has one exact page number.
            for text in _splitter.split_text(page.get_text().strip()):
                if len(text.strip()) >= MIN_CHUNK_CHARS:
                    chunks.append({"text": text.strip(), "page": number})
            if len(chunks) > max_chunks:
                raise PdfError(
                    f"This PDF is too long: the text limit was reached on page {number} "
                    f"of {len(doc)}. Upload a shorter document or split it."
                )
        if not chunks:
            raise PdfError("This PDF has no selectable text. Scanned pages are not supported.")
        return len(doc), chunks
