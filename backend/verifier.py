"""Verification, no-invention guard, vague-term detection, and source highlighting."""

from __future__ import annotations

import re
from typing import List, Optional, Tuple

from .schemas import HighlightSpan, RequirementItem, RequirementStatus

# Curated ambiguity vocabulary per Stage 6 of the BriefReady workflow
VAGUE_TERMS: Tuple[str, ...] = (
    "modern",
    "simple",
    "quickly",
    "quick",
    "asap",
    "as soon as possible",
    "professional",
    "clean",
    "nice",
    "good",
    "great",
    "fast",
    "soon",
    "urgent",
    "affordable",
    "cheap",
    "budget-friendly",
    "user-friendly",
    "user friendly",
    "intuitive",
    "scalable",
    "robust",
    "seamless",
    "sleek",
    "minimal",
    "minimalist",
    "attractive",
    "premium",
    "standard",
    "basic",
    "regular",
    "flexible",
    "easy",
    "efficient",
    "engaging",
    "high-quality",
    "high quality",
    "etc",
)

_QUOTE_TRANSLATION = str.maketrans(
    {
        "\u201c": '"',
        "\u201d": '"',
        "\u2018": "'",
        "\u2019": "'",
        "\u2013": "-",
        "\u2014": "-",
    }
)


def _normalize_for_match(text: str) -> str:
    return text.translate(_QUOTE_TRANSLATION).strip()


def detect_vague_terms(text: str) -> List[str]:
    """Return sorted unique vague terms found in the given text (case-insensitive, word-boundary)."""
    if not text:
        return []
    found: List[str] = []
    seen = set()
    lowered = _normalize_for_match(text).lower()
    for term in VAGUE_TERMS:
        pattern = r"(?<!\w)" + re.escape(term) + r"(?!\w)"
        if re.search(pattern, lowered):
            if term not in seen:
                seen.add(term)
                found.append(term)
    return found


def detect_sensitive_data(text: str) -> List[str]:
    """Detect common sensitive patterns client-side/server-side to warn users without storing text."""
    warnings: List[str] = []
    if not text:
        return warnings
    if re.search(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", text):
        warnings.append("Possible email address detected. Consider removing personal contact details.")
    if re.search(r"(?:\+?\d[\d\s\-()]{7,}\d)", text):
        warnings.append("Possible phone or account number detected. Avoid pasting real customer identifiers.")
    if re.search(r"\b(?:AIza[0-9A-Za-z\-_]{20,}|sk-[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,}|Bearer\s+[A-Za-z0-9\-._~+/]+=*)\b", text):
        warnings.append("Possible API key or access token detected. Remove secrets immediately.")
    if re.search(r"\b(?:password|passcode|otp|cvv|pin)\s*[:=]\s*\S+", text, re.IGNORECASE):
        warnings.append("Possible credential or password field detected. Remove sensitive credentials.")
    return warnings


def find_phrase_span(original_text: str, phrase: Optional[str]) -> Optional[Tuple[int, int, str]]:
    """Locate a supporting phrase in original_text, tolerating smart quotes, case, and whitespace."""
    if not original_text or not phrase:
        return None

    candidate = phrase.strip().strip('"\'\u201c\u201d\u2018\u2019')
    if len(candidate) < 2:
        return None

    # 1. Exact substring match
    idx = original_text.find(candidate)
    if idx != -1:
        return idx, idx + len(candidate), original_text[idx : idx + len(candidate)]

    # 2. Case-insensitive + quote-normalized match
    norm_orig = _normalize_for_match(original_text)
    norm_cand = _normalize_for_match(candidate)
    idx_ci = norm_orig.lower().find(norm_cand.lower())
    if idx_ci != -1:
        end_ci = idx_ci + len(norm_cand)
        return idx_ci, end_ci, original_text[idx_ci:end_ci]

    # 3. Whitespace-collapsed regex match mapped back to original_text indices
    tokens = [re.escape(tok) for tok in norm_cand.split() if tok]
    if not tokens:
        return None
    pattern = r"\s+".join(tokens)
    match = re.search(pattern, norm_orig, re.IGNORECASE)
    if match:
        return match.start(), match.end(), original_text[match.start() : match.end()]

    return None


def apply_no_invention_guard(
    original_text: str,
    items: List[RequirementItem],
    *,
    allow_user_override: bool = False,
) -> Tuple[List[RequirementItem], int]:
    """Enforce the no-invention rule: Confirmed items must map to verbatim source text.

    Returns (updated_items, downgrade_count).
    """
    updated: List[RequirementItem] = []
    downgrades = 0

    for item in items:
        copy = item.model_copy(deep=True)
        span = find_phrase_span(original_text, copy.source_phrase)

        if span is not None:
            copy.source_phrase = span[2]
            copy.verified_in_source = True
            if not copy.vague_terms:
                copy.vague_terms = detect_vague_terms(span[2])
        else:
            copy.verified_in_source = False

        if copy.status == RequirementStatus.CONFIRMED:
            if not copy.verified_in_source:
                if allow_user_override and copy.user_edited:
                    # User explicitly confirmed this item (e.g., after a client reply)
                    copy.downgraded_reason = None
                else:
                    copy.status = RequirementStatus.UNCLEAR
                    copy.downgraded_reason = (
                        "Downgraded by no-invention guard: supporting phrase not found verbatim in original request."
                    )
                    if copy.explanation:
                        copy.explanation = (
                            f"{copy.explanation} (Auto-downgraded: phrase could not be verified in original text.)"
                        )
                    else:
                        copy.explanation = "Auto-downgraded: phrase could not be verified in original text."
                    downgrades += 1

        elif copy.status == RequirementStatus.MISSING:
            if not copy.verified_in_source:
                copy.source_phrase = None

        updated.append(copy)

    return updated, downgrades


def build_highlights(original_text: str, items: List[RequirementItem]) -> List[HighlightSpan]:
    """Build non-overlapping highlight spans for the preserved original text.

    Priority: explicit vague terms and Unclear item spans render as 'unclear' (amber);
    Confirmed item spans render as 'confirmed' (green).
    """
    if not original_text:
        return []

    n = len(original_text)
    char_kind: List[Optional[str]] = [None] * n
    char_items: List[set[str]] = [set() for _ in range(n)]

    # Layer 1: Confirmed spans
    for item in items:
        if item.status != RequirementStatus.CONFIRMED or not item.source_phrase:
            continue
        span = find_phrase_span(original_text, item.source_phrase)
        if not span:
            continue
        start, end, _ = span
        for i in range(start, min(end, n)):
            if char_kind[i] is None:
                char_kind[i] = "confirmed"
            char_items[i].add(item.id)

    # Layer 2: Unclear spans override Confirmed on the overlapping vague region
    for item in items:
        if item.status != RequirementStatus.UNCLEAR or not item.source_phrase:
            continue
        span = find_phrase_span(original_text, item.source_phrase)
        if not span:
            continue
        start, end, _ = span
        for i in range(start, min(end, n)):
            char_kind[i] = "unclear"
            char_items[i].add(item.id)

    # Layer 3: Explicit vague vocabulary in the original text always highlights amber
    norm_orig = _normalize_for_match(original_text).lower()
    for term in VAGUE_TERMS:
        pattern = r"(?<!\w)" + re.escape(term) + r"(?!\w)"
        for match in re.finditer(pattern, norm_orig):
            for i in range(match.start(), min(match.end(), n)):
                char_kind[i] = "unclear"

    # Merge contiguous characters with identical kind and item_ids
    spans: List[HighlightSpan] = []
    i = 0
    while i < n:
        if char_kind[i] is None:
            i += 1
            continue
        kind = char_kind[i]
        ids = frozenset(char_items[i])
        j = i + 1
        while j < n and char_kind[j] == kind and frozenset(char_items[j]) == ids:
            j += 1
        spans.append(
            HighlightSpan(
                start=i,
                end=j,
                text=original_text[i:j],
                kind=kind,
                item_ids=sorted(ids),
            )
        )
        i = j

    return spans
