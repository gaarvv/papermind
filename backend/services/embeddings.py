"""all-MiniLM-L6-v2 embeddings on ONNX Runtime.

This is the same model sentence-transformers would load, without the PyTorch
install, so it fits in a 512 MB instance.

Run `python -m services.embeddings` at build time to download the model ahead
of the first request.
"""
import threading
from pathlib import Path

from chromadb.utils.embedding_functions import ONNXMiniLM_L6_V2

# Kept inside the project so that a model fetched at build time ships with the deploy.
ONNXMiniLM_L6_V2.DOWNLOAD_PATH = (
    Path(__file__).resolve().parent.parent / ".model_cache" / ONNXMiniLM_L6_V2.MODEL_NAME
)

_model = None
_lock = threading.Lock()


def embed(texts: list[str]) -> list[list[float]]:
    global _model
    vectors = []
    for text in texts:
        # One at a time: batching is no faster on CPU and costs about 100 MB. Releasing
        # the lock each time also lets a question slip in during a long upload.
        with _lock:
            if _model is None:
                _model = ONNXMiniLM_L6_V2(preferred_providers=["CPUExecutionProvider"])
            vectors.append(_model([text])[0].tolist())
    return vectors


def embed_one(text: str) -> list[float]:
    return embed([text])[0]


if __name__ == "__main__":
    print(f"Embedding model ready ({len(embed_one('warm up'))} dimensions)")
