"""Sample requests, cached demo response, and rule-based fallback analyzer."""

from __future__ import annotations

import re
from typing import Dict, List, Tuple

from .schemas import (
    ClarificationQuestion,
    QuestionPriority,
    RequirementCategory,
    RequirementItem,
    RequirementStatus,
)
from .verifier import detect_vague_terms, find_phrase_span

SAMPLE_CLOTHING_TEXT = (
    "Build a modern website quickly for my clothing business. "
    "It should have payment options and look professional."
)

SAMPLE_REQUESTS: List[Dict[str, str]] = [
    {
        "id": "clothing-site",
        "label": "Clothing Business Website",
        "tag": "Vague + Missing Details",
        "text": SAMPLE_CLOTHING_TEXT,
    },
    {
        "id": "clinic-booking",
        "label": "Dental Clinic Booking App",
        "tag": "Partial Scope",
        "text": (
            "We need a simple patient booking portal for our dental clinic by next month. "
            "Patients should be able to pick a dentist, book a slot, and get WhatsApp reminders. "
            "Make it clean and mobile-friendly. Let us know your best price."
        ),
    },
    {
        "id": "saas-redesign",
        "label": "B2B Analytics Dashboard",
        "tag": "Technical + Ambiguous",
        "text": (
            "Looking to redesign our existing React analytics dashboard ASAP so it feels scalable "
            "and intuitive for enterprise clients. Needs role-based access, CSV export, and dark mode. "
            "Our designer has some Figma drafts ready, budget is around $2,500."
        ),
    },
]


def _cached_clothing_demo(original_text: str) -> Tuple[List[RequirementItem], List[ClarificationQuestion]]:
    """Curated demo baseline matching Section 5 / Sample Demonstration (pages 10-11)."""
    items = [
        RequirementItem(
            id="req-1",
            title="Website for a clothing business",
            status=RequirementStatus.CONFIRMED,
            category=RequirementCategory.DELIVERABLE,
            source_phrase="website for my clothing business",
            explanation="Explicitly requested as the primary deliverable.",
        ),
        RequirementItem(
            id="req-2",
            title="Payment options are required",
            status=RequirementStatus.CONFIRMED,
            category=RequirementCategory.FEATURE,
            source_phrase="should have payment options",
            explanation="Explicitly states the website must support payments.",
        ),
        RequirementItem(
            id="req-3",
            title='Meaning of "modern"',
            status=RequirementStatus.UNCLEAR,
            category=RequirementCategory.DESIGN,
            source_phrase="modern website",
            vague_terms=["modern"],
            explanation='"Modern" is subjective and can mean minimal, bold, editorial, or animated.',
        ),
        RequirementItem(
            id="req-4",
            title='Meaning of "professional"',
            status=RequirementStatus.UNCLEAR,
            category=RequirementCategory.DESIGN,
            source_phrase="look professional",
            vague_terms=["professional"],
            explanation="Needs visual references or brand guidelines to avoid design rework.",
        ),
        RequirementItem(
            id="req-5",
            title='Meaning of "quickly"',
            status=RequirementStatus.UNCLEAR,
            category=RequirementCategory.TIMELINE,
            source_phrase="website quickly",
            vague_terms=["quickly"],
            explanation='"Quickly" could mean 3 days, 2 weeks, or before a specific launch date.',
        ),
        RequirementItem(
            id="req-6",
            title="Number of pages and site structure",
            status=RequirementStatus.MISSING,
            category=RequirementCategory.FEATURE,
            source_phrase=None,
            explanation="Not mentioned in the request (e.g., landing page vs. full catalog).",
        ),
        RequirementItem(
            id="req-7",
            title="Specific payment methods and gateway",
            status=RequirementStatus.MISSING,
            category=RequirementCategory.FEATURE,
            source_phrase=None,
            explanation="Not mentioned in the request (e.g., UPI, cards, Stripe, Razorpay, COD).",
        ),
        RequirementItem(
            id="req-8",
            title="Budget range",
            status=RequirementStatus.MISSING,
            category=RequirementCategory.BUDGET,
            source_phrase=None,
            explanation="Not mentioned in the request.",
        ),
        RequirementItem(
            id="req-9",
            title="Target launch date / deadline",
            status=RequirementStatus.MISSING,
            category=RequirementCategory.TIMELINE,
            source_phrase=None,
            explanation='"Quickly" is not a calendar date.',
        ),
        RequirementItem(
            id="req-10",
            title="Who provides product photos and descriptions",
            status=RequirementStatus.MISSING,
            category=RequirementCategory.CONTENT,
            source_phrase=None,
            explanation="Not mentioned in the request; delays launch if unassigned.",
        ),
    ]

    # Normalize source phrase span to actual text if needed
    for item in items:
        if item.id == "req-1":
            # In the sample sentence "Build a modern website quickly for my clothing business."
            # extract verbatim slice if exact wording differs
            span = find_phrase_span(original_text, "website quickly for my clothing business")
            if span:
                item.source_phrase = span[2]

    questions = [
        ClarificationQuestion(
            id="q-1",
            priority=QuestionPriority.HIGH,
            question="Which pages do you need (for example Home, Products, About, Contact)?",
            rationale="Determines total build scope and information architecture.",
            related_item_id="req-6",
        ),
        ClarificationQuestion(
            id="q-2",
            priority=QuestionPriority.HIGH,
            question="Should customers order and pay directly on the website? If so, which payment methods (for example UPI, cards, cash on delivery)?",
            rationale="Clarifies whether full e-commerce checkout or simple payment links are needed.",
            related_item_id="req-7",
        ),
        ClarificationQuestion(
            id="q-3",
            priority=QuestionPriority.HIGH,
            question='Is there a specific date the website must be live? What does "quickly" mean for you?',
            rationale="Sets realistic delivery milestones and launch planning.",
            related_item_id="req-9",
        ),
        ClarificationQuestion(
            id="q-4",
            priority=QuestionPriority.HIGH,
            question="What budget range do you have in mind for this project?",
            rationale="Aligns feature complexity with available budget before quoting.",
            related_item_id="req-8",
        ),
        ClarificationQuestion(
            id="q-5",
            priority=QuestionPriority.MEDIUM,
            question="Who will provide product photos and descriptions, and by when?",
            rationale="Prevents content bottlenecks during development.",
            related_item_id="req-10",
        ),
        ClarificationQuestion(
            id="q-6",
            priority=QuestionPriority.LOW,
            question='Can you share two or three websites that look "modern" and "professional" to you, and say what you like about them?',
            rationale="Turns subjective style words into concrete design references.",
            related_item_id="req-3",
        ),
    ]
    return items, questions


_DELIVERABLE_PATTERNS: List[Tuple[str, str]] = [
    (r"\b(?:web\s*app|web\s*application|portal|platform)\b", "Web application / portal"),
    (r"\b(?:e-?commerce|online\s*store|shop|storefront)\b", "Online store / e-commerce platform"),
    (r"\b(?:landing\s*page)\b", "Landing page"),
    (r"\b(?:website|site)\b", "Website"),
    (r"\b(?:mobile\s*app|ios\s*app|android\s*app|app)\b", "Mobile or web app"),
    (r"\b(?:dashboard|admin\s*panel)\b", "Analytics / admin dashboard"),
    (r"\b(?:redesign|revamp)\b", "Product redesign"),
    (r"\b(?:api|backend|integration)\b", "Backend API / integration"),
]

_FEATURE_PATTERNS: List[Tuple[str, str]] = [
    (r"\b(?:payment|payments|checkout|pay|stripe|razorpay|upi|billing)\b", "Payment / billing support"),
    (r"\b(?:booking|appointment|slot|schedule|calendar)\b", "Appointment / slot booking"),
    (r"\b(?:whatsapp|sms|email\s*notification|notifications|reminders)\b", "Automated reminders / notifications"),
    (r"\b(?:role-based|rbac|login|auth|authentication|accounts|sign\s*in)\b", "User authentication / role-based access"),
    (r"\b(?:csv\s*export|export|pdf\s*export|reports?)\b", "Data export / reporting"),
    (r"\b(?:dark\s*mode|theme)\b", "Dark mode / theme support"),
    (r"\b(?:search|filter|filters)\b", "Search and filtering"),
    (r"\b(?:chat|messaging|support\s*bot|chatbot)\b", "Chat / messaging capability"),
    (r"\b(?:blog|cms|articles)\b", "Content / blog management"),
    (r"\b(?:cart|catalog|inventory|products)\b", "Product catalog / cart"),
]

_VAGUE_CATEGORY_HINTS: Dict[str, RequirementCategory] = {
    "quickly": RequirementCategory.TIMELINE,
    "quick": RequirementCategory.TIMELINE,
    "asap": RequirementCategory.TIMELINE,
    "as soon as possible": RequirementCategory.TIMELINE,
    "soon": RequirementCategory.TIMELINE,
    "urgent": RequirementCategory.TIMELINE,
    "fast": RequirementCategory.TIMELINE,
    "affordable": RequirementCategory.BUDGET,
    "cheap": RequirementCategory.BUDGET,
    "budget-friendly": RequirementCategory.BUDGET,
    "modern": RequirementCategory.DESIGN,
    "professional": RequirementCategory.DESIGN,
    "clean": RequirementCategory.DESIGN,
    "sleek": RequirementCategory.DESIGN,
    "minimal": RequirementCategory.DESIGN,
    "minimalist": RequirementCategory.DESIGN,
    "attractive": RequirementCategory.DESIGN,
    "nice": RequirementCategory.DESIGN,
}


def _extract_clause_around(text: str, start: int, end: int) -> str:
    """Return a readable whole-word phrase from the same sentence/clause containing [start:end]."""
    left_sep = max(text.rfind(".", 0, start), text.rfind("\n", 0, start), text.rfind(",", 0, start))
    right_candidates = [idx for idx in (text.find(".", end), text.find("\n", end), text.find(",", end)) if idx != -1]
    right_sep = min(right_candidates) if right_candidates else len(text)
    clause = text[left_sep + 1 : right_sep].strip()
    if len(clause) > 100:
        win_start = max(0, start - 24)
        while win_start > 0 and not text[win_start - 1].isspace():
            win_start -= 1
        win_end = min(len(text), end + 30)
        while win_end < len(text) and not text[win_end].isspace():
            win_end += 1
        clause = text[win_start:win_end].strip().rstrip(".,;:")
    return clause or text[start:end]


def analyze_with_fallback(original_text: str) -> Tuple[List[RequirementItem], List[ClarificationQuestion], str]:
    """Produce structured items and prioritised questions without an external LLM.

    Returns (items, questions, mode_tag) where mode_tag is 'cached' or 'fallback'.
    """
    normalized_input = " ".join(original_text.strip().split())
    if normalized_input.lower() == " ".join(SAMPLE_CLOTHING_TEXT.split()).lower():
        items, questions = _cached_clothing_demo(original_text)
        return items, questions, "cached"

    items: List[RequirementItem] = []
    questions: List[ClarificationQuestion] = []
    req_idx = 1
    q_idx = 1
    seen_titles = set()

    # 1. Deliverables
    for pattern, label in _DELIVERABLE_PATTERNS:
        m = re.search(pattern, original_text, re.IGNORECASE)
        if m and label not in seen_titles:
            phrase = _extract_clause_around(original_text, m.start(), m.end())
            vague_in_phrase = detect_vague_terms(phrase)
            seen_titles.add(label)
            items.append(
                RequirementItem(
                    id=f"req-{req_idx}",
                    title=label,
                    status=RequirementStatus.CONFIRMED,
                    category=RequirementCategory.DELIVERABLE,
                    source_phrase=phrase,
                    vague_terms=vague_in_phrase,
                    explanation="Explicitly requested deliverable in the client message.",
                )
            )
            req_idx += 1
            break  # primary deliverable

    # 2. Features
    for pattern, label in _FEATURE_PATTERNS:
        m = re.search(pattern, original_text, re.IGNORECASE)
        if m and label not in seen_titles:
            phrase = _extract_clause_around(original_text, m.start(), m.end())
            seen_titles.add(label)
            items.append(
                RequirementItem(
                    id=f"req-{req_idx}",
                    title=label,
                    status=RequirementStatus.CONFIRMED,
                    category=RequirementCategory.FEATURE,
                    source_phrase=phrase,
                    vague_terms=detect_vague_terms(phrase),
                    explanation="Feature explicitly mentioned in the client message.",
                )
            )
            req_idx += 1

    # 3. Explicit budget check
    budget_match = re.search(
        r"(?:\$|₹|INR|USD|EUR)\s?\d[\d,]*(?:\.\d+)?|\b\d[\d,]*\s*(?:dollars|rupees|k|usd|inr)\b",
        original_text,
        re.IGNORECASE,
    )
    has_budget = bool(budget_match)
    if budget_match:
        phrase = _extract_clause_around(original_text, budget_match.start(), budget_match.end())
        items.append(
            RequirementItem(
                id=f"req-{req_idx}",
                title=f"Stated budget: {budget_match.group(0)}",
                status=RequirementStatus.CONFIRMED,
                category=RequirementCategory.BUDGET,
                source_phrase=phrase,
                explanation="Budget figure mentioned in the request.",
            )
        )
        req_idx += 1

    # 4. Concrete timeline check (dates / numeric durations)
    date_match = re.search(
        r"\b(?:\d+\s*(?:days?|weeks?|months?)|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|"
        r"jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b",
        original_text,
        re.IGNORECASE,
    )
    has_concrete_deadline = bool(date_match)
    if date_match:
        phrase = _extract_clause_around(original_text, date_match.start(), date_match.end())
        items.append(
            RequirementItem(
                id=f"req-{req_idx}",
                title=f"Mentioned timeframe: {date_match.group(0)}",
                status=RequirementStatus.CONFIRMED,
                category=RequirementCategory.TIMELINE,
                source_phrase=phrase,
                explanation="Explicit timeframe stated by client.",
            )
        )
        req_idx += 1

    # 5. Content / design assets mentioned
    asset_match = re.search(r"\b(?:figma|brand\s*guidelines|logo|photos|copy|content|drafts?)\b", original_text, re.IGNORECASE)
    has_content_info = bool(asset_match)
    if asset_match:
        phrase = _extract_clause_around(original_text, asset_match.start(), asset_match.end())
        items.append(
            RequirementItem(
                id=f"req-{req_idx}",
                title=f"Existing assets referenced ({asset_match.group(0)})",
                status=RequirementStatus.CONFIRMED,
                category=RequirementCategory.CONTENT,
                source_phrase=phrase,
                explanation="Client referenced existing assets or drafts.",
            )
        )
        req_idx += 1

    # 6. Ambiguous / vague terms -> Unclear items
    vague_terms = detect_vague_terms(original_text)
    for term in vague_terms:
        span = find_phrase_span(original_text, term)
        if not span:
            continue
        phrase = _extract_clause_around(original_text, span[0], span[1])
        cat = _VAGUE_CATEGORY_HINTS.get(term, RequirementCategory.OTHER)
        items.append(
            RequirementItem(
                id=f"req-{req_idx}",
                title=f'Meaning of "{term}"',
                status=RequirementStatus.UNCLEAR,
                category=cat,
                source_phrase=phrase,
                vague_terms=[term],
                explanation=f'"{term}" is subjective and needs concrete acceptance criteria.',
            )
        )
        req_idx += 1

    # 7. Missing essentials + corresponding prioritised questions
    if not any(i.category == RequirementCategory.DELIVERABLE for i in items):
        miss_id = f"req-{req_idx}"
        items.append(
            RequirementItem(
                id=miss_id,
                title="Primary deliverable / platform type",
                status=RequirementStatus.MISSING,
                category=RequirementCategory.DELIVERABLE,
                explanation="Not clearly specified (website, mobile app, internal tool, etc.).",
            )
        )
        req_idx += 1
        questions.append(
            ClarificationQuestion(
                id=f"q-{q_idx}",
                priority=QuestionPriority.HIGH,
                question="What exact product or deliverable do you need built (website, web app, mobile app, or redesign)?",
                rationale="Defines architecture, stack, and base effort.",
                related_item_id=miss_id,
            )
        )
        q_idx += 1

    # Scope / pages / core screens
    miss_scope_id = f"req-{req_idx}"
    items.append(
        RequirementItem(
            id=miss_scope_id,
            title="Complete list of pages, screens, or user flows",
            status=RequirementStatus.MISSING,
            category=RequirementCategory.FEATURE,
            explanation="Exact pages, user roles, and edge cases are not listed.",
        )
    )
    req_idx += 1
    questions.append(
        ClarificationQuestion(
            id=f"q-{q_idx}",
            priority=QuestionPriority.HIGH,
            question="Which specific pages or user flows must be included in the first release?",
            rationale="Prevents hidden screens or workflows from expanding scope mid-build.",
            related_item_id=miss_scope_id,
        )
    )
    q_idx += 1

    if not has_concrete_deadline:
        miss_time_id = f"req-{req_idx}"
        items.append(
            RequirementItem(
                id=miss_time_id,
                title="Target launch date / hard deadline",
                status=RequirementStatus.MISSING,
                category=RequirementCategory.TIMELINE,
                explanation="No specific calendar date was provided.",
            )
        )
        req_idx += 1
        questions.append(
            ClarificationQuestion(
                id=f"q-{q_idx}",
                priority=QuestionPriority.HIGH,
                question="Is there a target launch date or milestone deadline we need to hit?",
                rationale="Determines delivery schedule and team capacity.",
                related_item_id=miss_time_id,
            )
        )
        q_idx += 1

    if not has_budget:
        miss_bud_id = f"req-{req_idx}"
        items.append(
            RequirementItem(
                id=miss_bud_id,
                title="Budget range",
                status=RequirementStatus.MISSING,
                category=RequirementCategory.BUDGET,
                explanation="No budget range or pricing constraint was shared.",
            )
        )
        req_idx += 1
        questions.append(
            ClarificationQuestion(
                id=f"q-{q_idx}",
                priority=QuestionPriority.HIGH,
                question="What budget range have you allocated for this project?",
                rationale="Helps tailor scope and technical options before sending a quote.",
                related_item_id=miss_bud_id,
            )
        )
        q_idx += 1

    if not has_content_info:
        miss_cont_id = f"req-{req_idx}"
        items.append(
            RequirementItem(
                id=miss_cont_id,
                title="Who provides copy, images, and brand assets",
                status=RequirementStatus.MISSING,
                category=RequirementCategory.CONTENT,
                explanation="Content ownership and readiness are not stated.",
            )
        )
        req_idx += 1
        questions.append(
            ClarificationQuestion(
                id=f"q-{q_idx}",
                priority=QuestionPriority.MEDIUM,
                question="Will you provide the text, images, and branding assets, or should we include content creation?",
                rationale="Clarifies ownership and avoids launch delays.",
                related_item_id=miss_cont_id,
            )
        )
        q_idx += 1

    # Hosting / ownership responsibility
    if not re.search(r"\b(?:host|hosting|domain|deploy|vercel|aws|server)\b", original_text, re.IGNORECASE):
        miss_resp_id = f"req-{req_idx}"
        items.append(
            RequirementItem(
                id=miss_resp_id,
                title="Hosting, domain, and post-launch maintenance owner",
                status=RequirementStatus.MISSING,
                category=RequirementCategory.RESPONSIBILITY,
                explanation="Deployment environment and ongoing support responsibilities are not mentioned.",
            )
        )
        req_idx += 1
        questions.append(
            ClarificationQuestion(
                id=f"q-{q_idx}",
                priority=QuestionPriority.MEDIUM,
                question="Do you already have hosting/domain accounts set up, and will you need ongoing maintenance after launch?",
                rationale="Defines deployment responsibilities and post-launch support scope.",
                related_item_id=miss_resp_id,
            )
        )
        q_idx += 1

    if vague_terms:
        sample_vague = ", ".join(f'"{t}"' for t in vague_terms[:3])
        questions.append(
            ClarificationQuestion(
                id=f"q-{q_idx}",
                priority=QuestionPriority.LOW,
                question=f"You mentioned {sample_vague} — can you share 2–3 reference links or concrete examples of what that means for you?",
                rationale="Converts subjective adjectives into verifiable criteria.",
            )
        )

    return items, questions, "fallback"
