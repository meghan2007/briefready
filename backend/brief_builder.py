"""Deterministic structured brief and deliverables checklist builder."""

from __future__ import annotations

from typing import List, Tuple

from .schemas import (
    BriefSection,
    ChecklistStatus,
    DeliverableChecklistItem,
    RequirementCategory,
    RequirementItem,
    RequirementStatus,
)


def _format_unclear_note(unclear_items: List[RequirementItem]) -> str:
    terms: List[str] = []
    phrases: List[str] = []
    for item in unclear_items:
        for term in item.vague_terms:
            if term not in terms:
                terms.append(term)
        if item.source_phrase and item.source_phrase not in phrases:
            phrases.append(item.source_phrase)

    if terms:
        quoted = ", ".join(f'"{t}"' for t in terms)
        return f"To be confirmed. Client used {quoted}; meaning not yet defined."
    if phrases:
        quoted = ", ".join(f'"{p}"' for p in phrases[:2])
        return f"To be confirmed. Client mentioned {quoted}; details not yet defined."
    return "To be confirmed."


def _join_titles(items: List[RequirementItem]) -> str:
    parts: List[str] = []
    for item in items:
        title = item.title.strip().rstrip(".")
        if not title:
            continue
        if item.source_phrase and item.source_phrase.lower() not in title.lower() and len(item.source_phrase) <= 45:
            parts.append(f'{title} ("{item.source_phrase}")')
        else:
            parts.append(title)
    return "; ".join(parts)


def build_brief_and_checklist(
    items: List[RequirementItem],
) -> Tuple[List[BriefSection], List[DeliverableChecklistItem]]:
    """Assemble the 9-section BriefReady template from Confirmed items only.

    Open or unverified categories explicitly read 'To be confirmed'.
    """
    confirmed = [i for i in items if i.status == RequirementStatus.CONFIRMED]
    unclear = [i for i in items if i.status == RequirementStatus.UNCLEAR]
    missing = [i for i in items if i.status == RequirementStatus.MISSING]

    def by_cat(pool: List[RequirementItem], *cats: RequirementCategory) -> List[RequirementItem]:
        return [i for i in pool if i.category in cats]

    # 1. Project
    proj_conf = by_cat(confirmed, RequirementCategory.DELIVERABLE)
    if proj_conf:
        project_text = proj_conf[0].title
    elif confirmed:
        project_text = confirmed[0].title
    else:
        project_text = "To be confirmed"

    # 2. Objective
    obj_conf = by_cat(confirmed, RequirementCategory.OBJECTIVE)
    obj_unc = by_cat(unclear, RequirementCategory.OBJECTIVE)
    if obj_conf:
        objective_text = _join_titles(obj_conf)
    elif obj_unc:
        objective_text = _format_unclear_note(obj_unc)
    else:
        objective_text = "To be confirmed"

    # 3. Confirmed requirements
    if confirmed:
        confirmed_text = "\n".join(f"• {i.title}" for i in confirmed)
    else:
        confirmed_text = "To be confirmed (no verified requirements extracted yet)"

    # 4. Pages and features
    feat_conf = by_cat(confirmed, RequirementCategory.FEATURE)
    feat_open = by_cat(unclear + missing, RequirementCategory.FEATURE, RequirementCategory.DELIVERABLE)
    feat_parts: List[str] = []
    if feat_conf:
        feat_parts.append(f"Confirmed: {_join_titles(feat_conf)}.")
    if feat_open:
        open_labels = ", ".join(i.title for i in feat_open[:3])
        feat_parts.append(f"Open / To be confirmed: {open_labels}.")
    pages_features_text = " ".join(feat_parts) if feat_parts else "To be confirmed"

    # 5. Design direction
    des_conf = by_cat(confirmed, RequirementCategory.DESIGN)
    des_unc = by_cat(unclear, RequirementCategory.DESIGN)
    if des_conf and not des_unc:
        design_text = _join_titles(des_conf)
    elif des_conf and des_unc:
        design_text = f"{_join_titles(des_conf)}. {_format_unclear_note(des_unc)}"
    elif des_unc:
        design_text = _format_unclear_note(des_unc)
    else:
        design_text = "To be confirmed"

    # 6. Timeline
    time_conf = by_cat(confirmed, RequirementCategory.TIMELINE)
    time_unc = by_cat(unclear, RequirementCategory.TIMELINE)
    time_mis = by_cat(missing, RequirementCategory.TIMELINE)
    if time_conf:
        timeline_text = _join_titles(time_conf)
    elif time_unc:
        timeline_text = f"{_format_unclear_note(time_unc)} No concrete date given."
    elif time_mis:
        timeline_text = "To be confirmed (no deadline stated)"
    else:
        timeline_text = "To be confirmed"

    # 7. Budget
    bud_conf = by_cat(confirmed, RequirementCategory.BUDGET)
    bud_unc = by_cat(unclear, RequirementCategory.BUDGET)
    if bud_conf:
        budget_text = _join_titles(bud_conf)
    elif bud_unc:
        budget_text = _format_unclear_note(bud_unc)
    else:
        budget_text = "To be confirmed"

    # 8. Content
    cont_conf = by_cat(confirmed, RequirementCategory.CONTENT)
    cont_open = by_cat(unclear + missing, RequirementCategory.CONTENT)
    if cont_conf:
        content_text = _join_titles(cont_conf)
    elif cont_open:
        content_text = f"Provider: To be confirmed ({cont_open[0].title})"
    else:
        content_text = "Provider: To be confirmed"

    # 9. Responsibilities
    resp_conf = by_cat(confirmed, RequirementCategory.RESPONSIBILITY, RequirementCategory.CONSTRAINT)
    resp_open = by_cat(unclear + missing, RequirementCategory.RESPONSIBILITY, RequirementCategory.CONSTRAINT)
    if resp_conf and not resp_open:
        resp_text = _join_titles(resp_conf)
    elif resp_conf and resp_open:
        resp_text = f"{_join_titles(resp_conf)}. Still open: {_join_titles(resp_open)}."
    else:
        resp_text = "To be confirmed"

    brief_sections = [
        BriefSection(
            key="project",
            label="Project",
            content=project_text,
            has_open_items=(project_text == "To be confirmed"),
        ),
        BriefSection(
            key="objective",
            label="Objective",
            content=objective_text,
            has_open_items=(not bool(obj_conf)),
        ),
        BriefSection(
            key="confirmed_requirements",
            label="Confirmed requirements",
            content=confirmed_text,
            has_open_items=(not bool(confirmed)),
        ),
        BriefSection(
            key="pages_and_features",
            label="Pages and features",
            content=pages_features_text,
            has_open_items=bool(feat_open) or not bool(feat_conf),
        ),
        BriefSection(
            key="design_direction",
            label="Design direction",
            content=design_text,
            has_open_items=(not bool(des_conf)) or bool(des_unc),
        ),
        BriefSection(
            key="timeline",
            label="Timeline",
            content=timeline_text,
            has_open_items=(not bool(time_conf)),
        ),
        BriefSection(
            key="budget",
            label="Budget",
            content=budget_text,
            has_open_items=(not bool(bud_conf)),
        ),
        BriefSection(
            key="content",
            label="Content (images, descriptions)",
            content=content_text,
            has_open_items=(not bool(cont_conf)),
        ),
        BriefSection(
            key="responsibilities",
            label="Responsibilities",
            content=resp_text,
            has_open_items=(not bool(resp_conf)) or bool(resp_open),
        ),
    ]

    # Deliverables checklist: Confirmed items + key Open items
    checklist: List[DeliverableChecklistItem] = []
    idx = 1
    for item in confirmed:
        if item.category in (
            RequirementCategory.DELIVERABLE,
            RequirementCategory.FEATURE,
            RequirementCategory.OBJECTIVE,
            RequirementCategory.CONTENT,
            RequirementCategory.DESIGN,
            RequirementCategory.OTHER,
        ):
            checklist.append(
                DeliverableChecklistItem(
                    id=f"chk-{idx}",
                    title=item.title,
                    status=ChecklistStatus.CONFIRMED,
                    checked=False,
                    notes=f'Verified from: "{item.source_phrase}"' if item.source_phrase else "Confirmed by user",
                )
            )
            idx += 1

    for item in unclear + missing:
        if item.category in (
            RequirementCategory.DELIVERABLE,
            RequirementCategory.FEATURE,
            RequirementCategory.CONTENT,
            RequirementCategory.TIMELINE,
            RequirementCategory.BUDGET,
        ):
            checklist.append(
                DeliverableChecklistItem(
                    id=f"chk-{idx}",
                    title=f"{item.title}: to be confirmed",
                    status=ChecklistStatus.OPEN,
                    checked=False,
                    notes=item.explanation or "Requires client confirmation",
                )
            )
            idx += 1

    if not checklist:
        checklist.append(
            DeliverableChecklistItem(
                id="chk-1",
                title="Project scope & deliverables: to be confirmed",
                status=ChecklistStatus.OPEN,
                checked=False,
                notes="No confirmed deliverables extracted yet.",
            )
        )

    return brief_sections, checklist
