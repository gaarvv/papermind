"""All tunable values in one place, read from environment variables."""
import os
from dataclasses import dataclass, field, fields

from dotenv import load_dotenv


@dataclass(frozen=True)
class Settings:
    groq_api_key: str = ""
    # Groq retires models a few times a year, so this must be easy to change.
    groq_model: str = "openai/gpt-oss-20b"
    allowed_origins: str = "*"  # comma-separated

    # Limits keep the service inside a 512 MB, fraction-of-a-CPU free instance.
    max_file_mb: int = 10
    max_documents: int = 5  # per session
    max_chunks_per_document: int = 400
    max_sessions: int = 20
    session_ttl_minutes: int = 120

    # Load the embedding model at startup, so the first upload is not slow.
    warm_up: bool = field(default=True, metadata={"env": False})

    @classmethod
    def from_env(cls) -> "Settings":
        load_dotenv()
        values = {}
        for f in fields(cls):
            raw = os.environ.get(f.name.upper())
            if raw and f.metadata.get("env", True):
                values[f.name] = int(raw) if f.type in (int, "int") else raw
        return cls(**values)
