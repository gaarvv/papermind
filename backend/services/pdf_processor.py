import threading

import pymupdf
from langchain_text_splitters import RecursiveCharacterTextSplitter

MIN_CHUNK_CHARS = 30

# MuPDF is not thread-safe, and FastAPI runs our endpoints in a thread pool.
_lock = threading.Lock()

_splitter = RecursiveCharacterTextSplitter(
    chunk_size=500,
    chunk_overlap=50,
    separators=["\n\n", "\n", ". ", " ", ""],
)


class PDFError(ValueError):
    """A problem with the PDF itself. The message is safe to show to the user."""


def extract_and_chunk(
    content: bytes, filename: str, doc_id: str, max_pages: int
) -> tuple[list[dict], int]:
    """Split a PDF into chunks with page metadata. Returns (chunks, page count)."""
    with _lock:
        try:
            doc = pymupdf.open(stream=content, filetype="pdf")
        except Exception as e:
            raise PDFError("This file is damaged or isn't really a PDF.") from e
        with doc:
            if doc.needs_pass:
                raise PDFError("This PDF is password-protected. Remove the password and try again.")
            page_count = len(doc)
            if page_count > max_pages:
                raise PDFError(f"This PDF has {page_count} pages. The limit is {max_pages}.")
            pages = [page.get_text() for page in doc]

    chunks = []
    for page_number, page_text in enumerate(pages, start=1):
        for raw in _splitter.split_text(page_text):
            text = raw.strip()
            if len(text) < MIN_CHUNK_CHARS:
                continue
            index = len(chunks)
            chunks.append({
                "id": f"{doc_id}_{index}",
                "text": text,
                "metadata": {
                    "doc_id": doc_id,
                    "filename": filename,
                    "page": page_number,
                    "chunk_index": index,
                },
            })

    if not chunks:
        raise PDFError(
            "No readable text found. This is probably a scan; use a PDF with selectable text."
        )
    return chunks, page_count


def render_page(path: str, page_number: int, width: int = 1400) -> bytes | None:
    """Render one page as PNG, or None if the page doesn't exist."""
    with _lock, pymupdf.open(path) as doc:
        if not 1 <= page_number <= len(doc):
            return None
        page = doc[page_number - 1]
        zoom = width / page.rect.width
        return page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False).tobytes("png")


def locate_text(path: str, page_number: int, text: str) -> list[dict]:
    """Find where a chunk sits on its page.

    Returns one box per line, as fractions of the page size, so the client can
    draw them over the page image at any scale.
    """
    with _lock, pymupdf.open(path) as doc:
        page = doc[page_number - 1]
        words = page.get_text("words")
        to_displayed = page.rotation_matrix
        page_width, page_height = page.rect.width, page.rect.height

    start, length = _find_run([w[4] for w in words], text.split())
    lines: dict[tuple, pymupdf.Rect] = {}
    for x0, y0, x1, y1, _, block, line, _ in words[start : start + length]:
        rect = pymupdf.Rect(x0, y0, x1, y1)
        lines[(block, line)] = lines[(block, line)] | rect if (block, line) in lines else rect

    boxes = []
    for rect in lines.values():
        rect = rect * to_displayed
        boxes.append({
            "x": round(rect.x0 / page_width, 4),
            "y": round(rect.y0 / page_height, 4),
            "w": round(rect.width / page_width, 4),
            "h": round(rect.height / page_height, 4),
        })
    return boxes


def _find_run(haystack: list[str], needle: list[str]) -> tuple[int, int]:
    """Locate `needle` as consecutive items of `haystack`: (start, length), or (0, 0).

    The splitter can cut inside a word, so the first and last items may be partial.
    """
    n = len(needle)
    if n == 0:
        return 0, 0
    if n == 1:
        return next(((i, 1) for i, word in enumerate(haystack) if needle[0] in word), (0, 0))
    for i in range(len(haystack) - n + 1):
        if (
            haystack[i].endswith(needle[0])
            and haystack[i + 1 : i + n - 1] == needle[1:-1]
            and haystack[i + n - 1].startswith(needle[-1])
        ):
            return i, n
    return 0, 0
