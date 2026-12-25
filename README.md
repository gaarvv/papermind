# PaperMind

Upload PDFs, ask questions about them, and get answers with the file and page they came from.

## What it does

- Upload one or more PDFs and ask questions across all of them.
- Every answer lists the files and pages that were searched to produce it.
- The model is told to answer only from your documents, and to say "I couldn't find this in the uploaded documents" when the answer isn't there.

## How it works

PaperMind uses retrieval-augmented generation (RAG):

1. **Read:** PyMuPDF extracts the text of each page.
2. **Split:** the text is cut into chunks of up to 500 characters with a 50-character overlap. Each chunk keeps its file name and page number.
3. **Embed:** the `all-MiniLM-L6-v2` model turns each chunk into a vector, stored in ChromaDB.
4. **Search:** your question is embedded the same way, and the 5 closest chunks are found by cosine similarity.
5. **Answer:** a Llama 3.1 8B model, hosted on Groq, answers from those chunks.

| Part | Built with |
|---|---|
| Frontend | React 18, Vite |
| Backend | Python, FastAPI, ChromaDB, Sentence Transformers, PyMuPDF, Groq SDK |

## Run it locally

You need Python 3.11, Node.js and a [Groq API key](https://console.groq.com).

**Backend**

```bash
cd backend
python -m venv venv
source venv/bin/activate      # Windows: venv\Scripts\activate
pip install -r https://raw.githubusercontent.com/gaarvv/papermind-backend/main/requirements.txt
cp .env.example .env          # then add your GROQ_API_KEY
uvicorn main:app --reload
```

The dependencies come from the deployed [papermind-backend](https://github.com/gaarvv/papermind-backend) repo because `backend/requirements.txt` here is out of date. The embedding model downloads the first time you upload a PDF, so that upload is slow.

**Frontend**, in a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. The frontend looks for the backend on port 8000 unless you set `VITE_API_URL`.

## API

| Endpoint | What it does |
|---|---|
| `POST /upload` | Adds one or more PDFs |
| `GET /documents` | Lists uploaded documents |
| `DELETE /documents/{doc_id}` | Removes one document |
| `POST /query` | Answers a `question` and returns its sources |
| `DELETE /reset` | Removes every document |

## Limits

- **No accounts:** everyone using the same backend shares one set of documents, so don't upload anything private to a public deployment.
- **No permanent storage:** documents are held in memory and disappear when the backend restarts.
- **No scanned PDFs:** the file needs selectable text.

## Deployment

See [DEPLOYMENT.md](DEPLOYMENT.md). The deployed copies live in [papermind-frontend](https://github.com/gaarvv/papermind-frontend) and [papermind-backend](https://github.com/gaarvv/papermind-backend).
