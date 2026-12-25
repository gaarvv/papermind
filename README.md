# PaperMind

Ask questions across your PDFs and see the exact lines each answer comes from, highlighted on the original page.

## How it works

1. **Read** – PyMuPDF extracts each page's text, which is split into ~500-character passages (`services/pdf_processor.py`).
2. **Index** – each passage becomes a vector with all-MiniLM-L6-v2 on ONNX Runtime, stored in Chroma (`services/embeddings.py`, `services/vector_store.py`).
3. **Retrieve** – a question is embedded the same way, and the five closest passages are fetched.
4. **Answer** – a model on Groq answers from those passages only, citing them by number (`services/rag_chain.py`).
5. **Show** – each cited passage is located on its page, and the browser draws highlights over the rendered page.

Each browser sends a random workspace ID, and every read and write is scoped to it, so visitors can't see each other's files. Files are temporary: they go after a day without use, or when the server restarts.

## Run it locally

You need Python 3.11, Node 20.19 or newer, and a free [Groq API key](https://console.groq.com).

```bash
cd backend
python3.11 -m venv venv && source venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env    # then add your GROQ_API_KEY
uvicorn main:app --reload
```

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173.

## Test

```bash
cd backend && python -m pytest
```

The tests go through the HTTP API with the real embedding model. Only Groq's replies are faked, so they need no key.

## Good to know

- Each question is answered on its own; there is no follow-up memory yet.
- It finds passages rather than reading whole documents, so specific questions work better than "summarise this".
- Scanned PDFs need OCR first.
- `requirements.txt` is generated. Edit `requirements.in`, then run the command at the top of `requirements.txt`.

To put it online, see [DEPLOYMENT.md](DEPLOYMENT.md).
