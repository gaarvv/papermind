# Deployment Guide — PaperMind & CodeSage

Both projects follow the same pattern:
- **Backend** → Render.com (free tier)
- **Frontend** → Vercel (free tier)

---

## Step 0 — Get your free Groq API key

1. Go to https://console.groq.com
2. Sign up (free, no credit card)
3. Click **API Keys → Create API Key**
4. Copy the key — you'll need it for both backends

---

## PAPERMIND

Both halves deploy straight from this repo. No need to split it into two.

### Backend (Render)

1. Go to https://render.com → **New → Blueprint** and pick this repo. Render reads `render.yaml`.
2. Paste your `GROQ_API_KEY` when asked, then deploy.
3. Copy your URL, for example `https://papermind-backend-xxxx.onrender.com`

Already have the service? Update it by hand instead, under **Settings**:
   - **Root Directory:** `backend`
   - **Build Command:** `pip install -r requirements.txt && python -m services.embeddings`
   - **Start Command:** `uvicorn main:app --host 0.0.0.0 --port $PORT`
   - **Environment:** `GROQ_API_KEY` = your key, `PYTHON_VERSION` = `3.11.11`

Deploys come from GitHub, not from Render watching the repo. Once the tests pass on `main`, CI calls Render's deploy hook, and only if something in `backend/` or `render.yaml` changed:
   1. In Render, open the service → **Settings** → **Deploy Hook**, and copy the address. Treat it like a password.
   2. In GitHub, open the repo → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**, name it `RENDER_DEPLOY_HOOK_URL`, and paste the address.
   3. If you later link the repo to Render through GitHub, turn Render's own **Auto-Deploy** off, or each push deploys twice.

> The build downloads the embedding model, so the first question doesn't have to.
> The free tier sleeps after 15 minutes. The site tells visitors while it wakes up.
> Uploaded PDFs are temporary and are cleared whenever the server restarts or sleeps.

### Frontend (Vercel)

1. Go to https://vercel.com → **Add New Project** and import this repo
2. Set **Root Directory** to `frontend`
3. In **Environment Variables**, add:
   - Key: `VITE_API_URL`
   - Value: your Render URL
   - Environments: Production and Preview, or preview builds look for the API on localhost
4. Click **Deploy**

Optional: set `ALLOWED_ORIGINS` on Render to your Vercel URL so only your site can call the API.

---

## CODESAGE

### Backend (Render)

1. Push `codesage/backend/` to a new GitHub repo named `codesage-backend`
2. Go to https://render.com → **New → Web Service**
3. Connect your GitHub repo
4. Fill in:
   - **Name:** `codesage-backend`
   - **Runtime:** Python 3
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `uvicorn main:app --host 0.0.0.0 --port $PORT`
5. Environment Variables:
   - Key: `GROQ_API_KEY`
   - Value: (your key from Step 0)
6. Deploy. Copy URL: `https://codesage-backend-xxxx.onrender.com`

> CodeSage backend is lightweight — no model download, starts fast.

### Frontend (Vercel)

1. Push `codesage/frontend/` to a new GitHub repo named `codesage-frontend`
2. Vercel → **Add New Project** → import `codesage-frontend`
3. Environment Variables:
   - Key: `VITE_API_URL`
   - Value: `https://codesage-backend-xxxx.onrender.com`
4. Deploy

---

## After deploying both

1. Test PaperMind: upload a PDF → ask a question
2. Test CodeSage: paste Python code → click Review
3. Add live URLs to your resume
4. Add live URLs and screenshots to GitHub READMEs
5. Start applying!

---

## Running locally (for development)

### Backend
```bash
cd papermind/backend          # or codesage/backend
python -m venv venv
source venv/bin/activate      # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
# Edit .env and add your GROQ_API_KEY
uvicorn main:app --reload
```
Backend runs at http://localhost:8000 (PaperMind) or :8001 (CodeSage)

### Frontend
```bash
cd papermind/frontend         # or codesage/frontend
npm install
cp .env.example .env.local
# Edit .env.local: VITE_API_URL=http://localhost:8000
npm run dev
```
Frontend runs at http://localhost:5173

---

## Common issues

| Problem | Fix |
|---------|-----|
| "The server has no GROQ_API_KEY set" | Add env variable in Render dashboard |
| CORS error in browser | Backend is not running — check Render logs |
| "Groq no longer serves the model" | Set `GROQ_MODEL` on Render to a [current model](https://console.groq.com/docs/models) |
| Vercel shows blank page | Check VITE_API_URL is set correctly in Vercel env |
| "No readable text found" on PDF | PDF is image-based (scanned). Use a text-based PDF |
| Render service sleeping | Free tier sleeps after 15 min — first request is slow |
