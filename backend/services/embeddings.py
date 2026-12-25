"""all-MiniLM-L6-v2 embeddings on ONNX Runtime.

This is the same model sentence-transformers would load, without the PyTorch
install, so it fits in a 512 MB instance.

Run `python -m services.embeddings` at build time to download the model ahead
of the first request.
"""
import threading
from functools import cached_property
from pathlib import Path

import onnxruntime
from chromadb.utils.embedding_functions import ONNXMiniLM_L6_V2


class MiniLM(ONNXMiniLM_L6_V2):
    """Chroma's model, tuned for a small server: same vectors for about a quarter of the CPU."""

    # Kept inside the project so that a model fetched at build time ships with the deploy.
    DOWNLOAD_PATH = (
        Path(__file__).resolve().parent.parent / ".model_cache" / ONNXMiniLM_L6_V2.MODEL_NAME
    )

    @cached_property
    def tokenizer(self):
        tokenizer = super().tokenizer
        tokenizer.no_padding()  # Chroma pads every text to 256 tokens
        return tokenizer

    @cached_property
    def model(self):
        options = onnxruntime.SessionOptions()
        options.log_severity_level = 3
        options.intra_op_num_threads = 1  # idle worker threads spin, using up a small CPU share
        path = self.DOWNLOAD_PATH / self.EXTRACTED_FOLDER_NAME / "model.onnx"
        return onnxruntime.InferenceSession(str(path), options, providers=["CPUExecutionProvider"])


_model = None
_lock = threading.Lock()


def embed(texts: list[str]) -> list[list[float]]:
    global _model
    vectors = []
    for text in texts:
        # One at a time: batching is no faster on CPU and costs memory. Releasing
        # the lock each time also lets a question slip in during a long upload.
        with _lock:
            if _model is None:
                _model = MiniLM()
            vectors.append(_model([text])[0].tolist())
    return vectors


def embed_one(text: str) -> list[float]:
    return embed([text])[0]


if __name__ == "__main__":
    print(f"Embedding model ready ({len(embed_one('warm up'))} dimensions)")
