"""Pydantic schemas for BriefReady API requests and responses."""

from enum import Enum
from typing import List, Optional
from pydantic import BaseModel, Field


class RequirementStatus(str, Enum):
    CONFIRMED = "Confirmed"
    UNCLEAR = "Unclear"
    MISSING = "Missing"


class RequirementCategory(str, Enum):
    DELIVERABLE = "Deliverable"
    FEATURE = "Feature"
    CONSTRAINT = "Constraint"
    TIMELINE = "Timeline"
    BUDGET = "Budget"
    RESPONSIBILITY = "Responsibility"
    DESIGN = "Design"
    CONTENT = "Content"
    OBJECTIVE = "Objective"
    OTHER = "Other"


class QuestionPriority(str, Enum):
    HIGH = "High"
    MEDIUM = "Medium"
    LOW = "Low"


class ChecklistStatus(str, Enum):
    CONFIRMED = "Confirmed"
    OPEN = "Open"


class RequirementItem(BaseModel):
    id: str = Field(..., description="Unique identifier for the requirement item.")
    title: str = Field(..., min_length=1, max_length=240, description="Short clear label for the requirement or gap.")
    status: RequirementStatus
    category: RequirementCategory = RequirementCategory.OTHER
    source_phrase: Optional[str] = Field(
        default=None,
        description="Exact verbatim phrase from the original request supporting this item, or null if Missing.",
    )
    explanation: str = Field(
        default="",
        description="Why this item is Confirmed, Unclear, or Missing.",
    )
    vague_terms: List[str] = Field(
        default_factory=list,
        description="Vague or ambiguous terms detected in the source phrase.",
    )
    verified_in_source: bool = Field(
        default=False,
        description="True only when code verified that source_phrase exists in the original request.",
    )
    downgraded_reason: Optional[str] = Field(
        default=None,
        description="Reason set by the no-invention guard if status was downgraded.",
    )
    user_edited: bool = Field(
        default=False,
        description="True when modified or created manually by the user.",
    )


class ClarificationQuestion(BaseModel):
    id: str
    priority: QuestionPriority
    question: str = Field(..., min_length=1, max_length=500)
    rationale: str = Field(default="", description="Brief note on how the answer affects scope, cost, or timeline.")
    related_item_id: Optional[str] = None
    selected: bool = True
    user_edited: bool = False


class DeliverableChecklistItem(BaseModel):
    id: str
    title: str = Field(..., min_length=1, max_length=240)
    status: ChecklistStatus
    checked: bool = False
    notes: str = ""
    user_edited: bool = False


class BriefSection(BaseModel):
    key: str
    label: str
    content: str
    has_open_items: bool = False
    user_edited: bool = False


class HighlightSpan(BaseModel):
    start: int
    end: int
    text: str
    kind: str  # "confirmed" | "unclear"
    item_ids: List[str] = Field(default_factory=list)


class AnalyzeRequest(BaseModel):
    request_text: str = Field(
        ...,
        min_length=3,
        max_length=8000,
        description="Raw client message pasted by the user.",
    )


class AnalyzeResponse(BaseModel):
    original_text: str
    analysis_mode: str = Field(
        ...,
        description="gemini | fallback | cached",
    )
    mode_notice: str = Field(
        ...,
        description="Honest explanation of which engine produced the draft.",
    )
    model_used: Optional[str] = None
    items: List[RequirementItem]
    questions: List[ClarificationQuestion]
    checklist: List[DeliverableChecklistItem]
    brief_sections: List[BriefSection]
    highlights: List[HighlightSpan]
    vague_terms_found: List[str]
    sensitive_warnings: List[str] = Field(default_factory=list)
    guard_downgrades: int = 0


class BriefBuildRequest(BaseModel):
    original_text: str = Field(..., min_length=1, max_length=8000)
    items: List[RequirementItem]


class BriefBuildResponse(BaseModel):
    brief_sections: List[BriefSection]
    checklist: List[DeliverableChecklistItem]
    highlights: List[HighlightSpan]
    guard_downgrades: int = 0
