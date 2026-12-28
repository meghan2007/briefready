# BriefReady — From Unclear Requests to Clear Project Briefs

**Team ByteForge** | HackTheFuture Hackathon by BuildX (Round 2 Prototype)  
Team Leader: Velaga Venkata Meghan | Member: Kurapati Sonika

BriefReady turns vague client chat/email messages into a structured, editable project brief—separating **Confirmed** requirements (each backed by an exact quoted source phrase) from **Unclear** wording and **Missing** decisions, alongside a **Deliverables Checklist** and **Prioritised Clarification Questions** ready to copy and send.

## Key Features Implemented (Round 2)
- **Zero-Login Instant Workflow**: Paste any client message or click a fictional sample to run end-to-end immediately.
- **Preserved Original Request with Highlights**: Read-only original wording stays visible beside results with green (`Confirmed`) and amber (`Unclear` / vague term) highlights.
- **Three-Way Classification & No-Invention Guard**: Backend (`backend/verifier.py`) verifies every `Confirmed` item's `source_phrase` against the original text and auto-downgrades any unverified claim to `Unclear`.
- **Vague-Term & Sensitive-Data Detection**: Flags subjective words (`modern`, `professional`, `quickly`, `simple`, `ASAP`, etc.) and warns if pasted text appears to contain emails, phone numbers, API keys, or passwords.
- **Editable Structured Brief**: 9-section brief built strictly from `Confirmed` items; open fields stay marked `To be confirmed`.
- **Deliverables Checklist & Prioritised Client Questions**: Interactive checklist (`Confirmed` vs `Open`), selectable `High`/`Medium`/`Low` questions ordered by scope/cost/timeline impact, and status overrides with live brief sync (`POST /api/brief`).
- **One-Click Copy**: Copy the Structured Brief, Deliverables Checklist, Selected Questions, or Full Package in one click.
- **Resilient Engine**: Uses Google Gemini structured JSON output (`google-genai`) when `GEMINI_API_KEY` is configured, and falls back cleanly to a deterministic rule-based analyzer (plus cached baseline demo) with honest mode labelling.

## Tech Stack
- **Frontend**: React 18, Vite, Lucide Icons
- **Backend**: Python FastAPI, Pydantic v2, Google GenAI SDK (`google-genai`)
- **Deployment**: Vercel (static React build in `dist/` + FastAPI serverless function in `api/index.py`)

## Local Development

### 1. Backend (FastAPI)
```bash
pip install -r requirements.txt
# Optional: copy .env.example to .env and add GEMINI_API_KEY
uvicorn backend.main:app --reload --port 8000
```

### 2. Frontend (React + Vite)
```bash
npm install
npm run dev
```
Open `http://localhost:5173`. Vite proxies `/api/*` to `http://127.0.0.1:8000`.

### 3. Run Tests
```bash
python -m pytest -v
```

## Deploying to Vercel
1. Push this repository to GitHub.
2. Import the repository into Vercel.
3. Add `GEMINI_API_KEY` (and optional `GEMINI_MODEL=gemini-flash-latest`) in Vercel Project Environment Variables.
4. Deploy — `vercel.json` builds the React frontend (`npm run build` -> `dist/`) and routes `/api/*` to `api/index.py`.

## Honest Limits
BriefReady helps you ask better questions. It does not write contracts, give legal advice, set prices, or promise timelines. Nothing is stored on any server by default.
