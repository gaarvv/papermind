"""Turns text into vectors with MiniLM-L6-v2, run by ONNX Runtime.

This is the same model sentence-transformers uses, without PyTorch. PyTorch
alone pushed the server past the 512 MB limit of a free Render instance.

Run `python -m services.embeddings` to download the model at build time.
"""
import os
import threading
from functools import cached_property
from pathlib import Path

import numpy as np
import onnxruntime
from chromadb.utils.embedding_functions import ONNXMiniLM_L6_V2

# Kept inside the project because Render only ships that folder to the server.
MODEL_DIR = Path(os.environ.get("MODEL_DIR") or Path(__file__).parent.parent / ".models")


class _Model(ONNXMiniLM_L6_V2):
    """ChromaDB's MiniLM, changed to use less memory on a small server."""

    DOWNLOAD_PATH = MODEL_DIR / "all-MiniLM-L6-v2"

    @cached_property
    def tokenizer(self):
        tokenizer = super().tokenizer
        # The parent pads every text to 256 tokens so that batches line up.
        # We embed one text at a time, so padding would only be wasted work.
        tokenizer.no_padding()
        return tokenizer

    @cached_property
    def model(self):
        options = onnxruntime.SessionOptions()
        options.log_severity_level = 3
        options.intra_op_num_threads = 1
        # The arena is a scratch buffer that grows and is never given back.
        options.enable_cpu_mem_arena = False
        return onnxruntime.InferenceSession(
            str(self.DOWNLOAD_PATH / self.EXTRACTED_FOLDER_NAME / "model.onnx"),
            sess_options=options,
            providers=["CPUExecutionProvider"],
        )


_model = _Model(preferred_providers=["CPUExecutionProvider"])
_lock = threading.Lock()


def embed(texts: list[str]) -> list[np.ndarray]:
    vectors = []
    for text in texts:
        # One text at a time across all requests caps memory. Releasing the
        # lock in between lets a question run during someone's long upload.
        with _lock:
            vectors.extend(_model([text]))
    return vectors


if __name__ == "__main__":
    print(f"Model ready in {MODEL_DIR}, {len(embed(['warm up'])[0])} dimensions")
