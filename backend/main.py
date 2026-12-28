"""BriefReady FastAPI application."""

from __future__ import annotations

import os
import time
from collections import defaultdict, deque
from typing import Deque, Dict

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware

from .analyzer import analyze_request
from .brief_builder import build_brief_and_checklist
from .fallback import SAMPLE_REQUESTS
from .schemas import (
    AnalyzeRequest,
    AnalyzeResponse,
    BriefBuildRequest,
    BriefBuildResponse,
)
from .verifier import (
    apply_no_invention_guard,
    build_highlights,
    detect_sensitive_data,
    detect_vague_terms,
)

load_dotenv()

app = FastAPI(
    title="BriefReady API",
    description="AI requirement clarification and structured brief generation with no-invention verification.",
    version="0.2.0",
)

_cors_origins = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins or ["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type"],
)

# Simple in-memory rate limit (no request content is ever stored or logged)
_RATE_WINDOW_SEC = 60
_RATE_MAX_REQUESTS = 40
_request_timestamps: Dict[str, Deque[float]] = defaultdict(deque)


def _enforce_rate_limit(request: Request) -> None:
    if os.getenv("BRIEFREADY_DISABLE_RATE_LIMIT") == "1":
        return
    client_ip = request.client.host if request.client else "unknown"
    now = time.monotonic()
    bucket = _request_timestamps[client_ip]
    while bucket and now - bucket[0] > _RATE_WINDOW_SEC:
        bucket.popleft()
    if len(bucket) >= _RATE_MAX_REQUESTS:
        raise HTTPException(
            status_code=429,
            detail="Too many requests. Please wait a moment before analyzing another brief.",
        )
    bucket.append(now)


@app.get("/api/health")
def health_check() -> dict:
    """Return service status without leaking secrets or user data."""
    has_key = bool(os.getenv("GEMINI_API_KEY", "").strip())
    model_name = os.getenv("GEMINI_MODEL", "gemini-flash-latest").strip() or "gemini-flash-latest"
    return {
        "status": "ok",
        "gemini_configured": has_key,
        "model": model_name if has_key else None,
        "storage": "none (ephemeral session)",
    }


@app.get("/api/samples")
def list_samples() -> dict:
    """Return built-in fictional sample requests for safe testing."""
    return {"samples": SAMPLE_REQUESTS}


@app.post("/api/analyze", response_model=AnalyzeResponse)
def analyze_endpoint(payload: AnalyzeRequest, request: Request) -> AnalyzeResponse:
    """Analyze a pasted client request into Confirmed, Unclear, and Missing items plus brief & questions."""
    _enforce_rate_limit(request)

    raw_text = payload.request_text
    if not raw_text.strip():
        raise HTTPException(status_code=400, detail="Please paste a client request before analyzing.")

    items, questions, mode, notice, model_used = analyze_request(raw_text)
    verified_items, downgrades = apply_no_invention_guard(raw_text, items, allow_user_override=False)
    brief_sections, checklist = build_brief_and_checklist(verified_items)
    highlights = build_highlights(raw_text, verified_items)
    vague_terms_found = detect_vague_terms(raw_text)
    sensitive_warnings = detect_sensitive_data(raw_text)

    return AnalyzeResponse(
        original_text=raw_text,
        analysis_mode=mode,
        mode_notice=notice,
        model_used=model_used,
        items=verified_items,
        questions=questions,
        checklist=checklist,
        brief_sections=brief_sections,
        highlights=highlights,
        vague_terms_found=vague_terms_found,
        sensitive_warnings=sensitive_warnings,
        guard_downgrades=downgrades,
    )


@app.post("/api/brief", response_model=BriefBuildResponse)
def rebuild_brief_endpoint(payload: BriefBuildRequest, request: Request) -> BriefBuildResponse:
    """Rebuild structured brief, deliverables checklist, and highlights from user-reviewed items."""
    _enforce_rate_limit(request)

    verified_items, downgrades = apply_no_invention_guard(
        payload.original_text,
        payload.items,
        allow_user_override=True,
    )
    brief_sections, checklist = build_brief_and_checklist(verified_items)
    highlights = build_highlights(payload.original_text, verified_items)

    return BriefBuildResponse(
        brief_sections=brief_sections,
        checklist=checklist,
        highlights=highlights,
        guard_downgrades=downgrades,
    )
