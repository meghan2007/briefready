import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bookmark,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Download,
  FileSearch,
  FileText,
  HelpCircle,
  ListChecks,
  MessageSquare,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Stethoscope,
  Trash2,
} from "lucide-react";
import {
  detectSensitivePatterns,
  formatBriefText,
  formatChecklistText,
  formatFullPackage,
  formatQuestionsText,
} from "./utils/formatters.js";

const DRAFTS_STORAGE_KEY = "briefready_saved_drafts_v1";

const FALLBACK_SAMPLES = [
  {
    id: "clothing-site",
    label: "Clothing Business Website",
    tag: "Vague + Missing Details",
    text: "Build a modern website quickly for my clothing business. It should have payment options and look professional.",
  },
  {
    id: "clinic-booking",
    label: "Dental Clinic Booking App",
    tag: "Partial Scope",
    text: "We need a simple patient booking portal for our dental clinic by next month. Patients should be able to pick a dentist, book a slot, and get WhatsApp reminders. Make it clean and mobile-friendly. Let us know your best price.",
  },
  {
    id: "saas-redesign",
    label: "B2B Analytics Dashboard",
    tag: "Technical + Ambiguous",
    text: "Looking to redesign our existing React analytics dashboard ASAP so it feels scalable and intuitive for enterprise clients. Needs role-based access, CSV export, and dark mode. Our designer has some Figma drafts ready, budget is around $2,500.",
  },
];

function sampleIcon(id) {
  if (id === "clothing-site") return <ShoppingBag size={15} />;
  if (id === "clinic-booking") return <Stethoscope size={15} />;
  return <BarChart3 size={15} />;
}

function renderHighlightedText(text, highlights) {
  if (!text) return null;
  if (!highlights || highlights.length === 0) return text;

  const nodes = [];
  let cursor = 0;

  highlights.forEach((span, idx) => {
    if (span.start > cursor) {
      nodes.push(text.slice(cursor, span.start));
    }
    const cls = span.kind === "unclear" ? "hl-unclear" : "hl-confirmed";
    nodes.push(
      <mark
        key={`${span.start}-${span.end}-${idx}`}
        className={cls}
        title={span.kind === "unclear" ? "Vague / Unclear wording" : "Verified Confirmed phrase"}
      >
        {text.slice(span.start, span.end)}
      </mark>
    );
    cursor = Math.max(cursor, span.end);
  });

  if (cursor < text.length) {
    nodes.push(text.slice(cursor));
  }
  return nodes;
}

function ClarityRing({ confirmedPct, unclearPct, clarityPct }) {
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const confLen = (confirmedPct / 100) * circumference;
  const uncLen = (unclearPct / 100) * circumference;
  const missLen = Math.max(circumference - confLen - uncLen, 0);

  return (
    <div className="donut-wrap" aria-label={`${clarityPct}% confirmed scope`}>
      <svg width="68" height="68" viewBox="0 0 68 68">
        <circle
          cx="34"
          cy="34"
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.14)"
          strokeWidth="7"
        />
        {missLen > 0 && (
          <circle
            cx="34"
            cy="34"
            r={radius}
            fill="none"
            stroke="#f87171"
            strokeWidth="7"
            strokeDasharray={`${missLen} ${circumference}`}
            strokeDashoffset={-(confLen + uncLen)}
            transform="rotate(-90 34 34)"
          />
        )}
        {uncLen > 0 && (
          <circle
            cx="34"
            cy="34"
            r={radius}
            fill="none"
            stroke="#fbbf24"
            strokeWidth="7"
            strokeDasharray={`${uncLen} ${circumference}`}
            strokeDashoffset={-confLen}
            transform="rotate(-90 34 34)"
          />
        )}
        {confLen > 0 && (
          <circle
            cx="34"
            cy="34"
            r={radius}
            fill="none"
            stroke="#34d399"
            strokeWidth="7"
            strokeDasharray={`${confLen} ${circumference}`}
            strokeDashoffset="0"
            transform="rotate(-90 34 34)"
            strokeLinecap="round"
          />
        )}
      </svg>
      <div className="donut-center">
        <div className="donut-pct">{clarityPct}%</div>
        <div className="donut-sub">Clear</div>
      </div>
    </div>
  );
}

export default function App() {
  const [samples, setSamples] = useState(FALLBACK_SAMPLES);
  const [inputText, setInputText] = useState(FALLBACK_SAMPLES[0].text);
  const [isEditingInput, setIsEditingInput] = useState(true);
  const [loading, setLoading] = useState(false);
  const [syncingBrief, setSyncingBrief] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const [analysis, setAnalysis] = useState(null);
  const [items, setItems] = useState([]);
  const [questions, setQuestions] = useState([]);
  const [checklist, setChecklist] = useState([]);
  const [briefSections, setBriefSections] = useState([]);
  const [highlights, setHighlights] = useState([]);
  const [needsBriefSync, setNeedsBriefSync] = useState(false);

  const [activeTab, setActiveTab] = useState("items");
  const [statusFilter, setStatusFilter] = useState("All");
  const [copiedKey, setCopiedKey] = useState("");

  const [showDrafts, setShowDrafts] = useState(false);
  const [savedDrafts, setSavedDrafts] = useState([]);

  const [newItemTitle, setNewItemTitle] = useState("");
  const [newItemStatus, setNewItemStatus] = useState("Confirmed");
  const [newChecklistTitle, setNewChecklistTitle] = useState("");
  const [newQuestionText, setNewQuestionText] = useState("");
  const [newQuestionPrio, setNewQuestionPrio] = useState("High");

  useEffect(() => {
    fetch("/api/samples")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.samples) && data.samples.length > 0) {
          setSamples(data.samples);
        }
      })
      .catch(() => {});

    try {
      const raw = localStorage.getItem(DRAFTS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setSavedDrafts(parsed);
      }
    } catch {
      // Ignore storage read errors
    }
  }, []);

  const liveSensitiveWarnings = useMemo(() => detectSensitivePatterns(inputText), [inputText]);

  const counts = useMemo(() => {
    let confirmed = 0;
    let unclear = 0;
    let missing = 0;
    for (const item of items) {
      if (item.status === "Confirmed") confirmed += 1;
      else if (item.status === "Unclear") unclear += 1;
      else if (item.status === "Missing") missing += 1;
    }
    const total = Math.max(confirmed + unclear + missing, 1);
    return {
      confirmed,
      unclear,
      missing,
      total,
      clarityPct: Math.round((confirmed / total) * 100),
      confirmedPct: (confirmed / total) * 100,
      unclearPct: (unclear / total) * 100,
    };
  }, [items]);

  const filteredItems = useMemo(() => {
    if (statusFilter === "All") return items;
    return items.filter((i) => i.status === statusFilter);
  }, [items, statusFilter]);

  const selectedQuestionsCount = useMemo(
    () => questions.filter((q) => q.selected).length,
    [questions]
  );

  const messagePreview = useMemo(() => formatQuestionsText(questions), [questions]);

  async function runAnalysis(textToAnalyze = inputText) {
    const trimmed = textToAnalyze.trim();
    if (trimmed.length < 3) {
      setErrorMsg("Please paste a client message (at least a few words) before analyzing.");
      return;
    }

    setLoading(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ request_text: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || "Analysis failed. Please try again.");
      }
      setAnalysis(data);
      setItems(data.items || []);
      setQuestions(data.questions || []);
      setChecklist(data.checklist || []);
      setBriefSections(data.brief_sections || []);
      setHighlights(data.highlights || []);
      setIsEditingInput(false);
      setNeedsBriefSync(false);
      setStatusFilter("All");
      setActiveTab("items");
    } catch (err) {
      setErrorMsg(err.message || "Could not reach the analysis service.");
    } finally {
      setLoading(false);
    }
  }

  async function syncBriefFromItems(nextItems = items) {
    if (!analysis) return;
    setSyncingBrief(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/brief", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          original_text: analysis.original_text,
          items: nextItems,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || "Could not rebuild brief.");
      }
      setBriefSections((prev) =>
        data.brief_sections.map((fresh) => {
          const existing = prev.find((p) => p.key === fresh.key);
          if (existing && existing.user_edited) {
            return existing;
          }
          return fresh;
        })
      );
      setChecklist(data.checklist || []);
      setHighlights(data.highlights || []);
      setNeedsBriefSync(false);
    } catch (err) {
      setErrorMsg(err.message || "Failed to sync brief.");
    } finally {
      setSyncingBrief(false);
    }
  }

  function handleResetBriefSections() {
    if (!analysis) return;
    setBriefSections((prev) => prev.map((s) => ({ ...s, user_edited: false })));
    setSyncingBrief(true);
    fetch("/api/brief", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        original_text: analysis.original_text,
        items,
      }),
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.brief_sections) setBriefSections(data.brief_sections);
        if (data.checklist) setChecklist(data.checklist);
        if (data.highlights) setHighlights(data.highlights);
        setNeedsBriefSync(false);
      })
      .catch(() => setErrorMsg("Failed to regenerate brief."))
      .finally(() => setSyncingBrief(false));
  }

  function updateItem(id, patch) {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch, user_edited: true } : item))
    );
    setNeedsBriefSync(true);
  }

  function deleteItem(id) {
    setItems((prev) => prev.filter((item) => item.id !== id));
    setNeedsBriefSync(true);
  }

  function addCustomItem(e) {
    e.preventDefault();
    const title = newItemTitle.trim();
    if (!title) return;
    const item = {
      id: `req-custom-${Date.now()}`,
      title,
      status: newItemStatus,
      category: "Other",
      source_phrase: null,
      explanation: "Added manually during review.",
      vague_terms: [],
      verified_in_source: false,
      downgraded_reason: null,
      user_edited: true,
    };
    setItems((prev) => [...prev, item]);
    setNewItemTitle("");
    setNeedsBriefSync(true);
  }

  function updateBriefSection(key, content) {
    setBriefSections((prev) =>
      prev.map((sec) =>
        sec.key === key
          ? {
              ...sec,
              content,
              has_open_items: content.toLowerCase().includes("to be confirmed"),
              user_edited: true,
            }
          : sec
      )
    );
  }

  function toggleChecklist(id) {
    setChecklist((prev) =>
      prev.map((c) => (c.id === id ? { ...c, checked: !c.checked, user_edited: true } : c))
    );
  }

  function updateChecklistTitle(id, title) {
    setChecklist((prev) =>
      prev.map((c) => (c.id === id ? { ...c, title, user_edited: true } : c))
    );
  }

  function deleteChecklistItem(id) {
    setChecklist((prev) => prev.filter((c) => c.id !== id));
  }

  function addChecklistItem(e) {
    e.preventDefault();
    const title = newChecklistTitle.trim();
    if (!title) return;
    setChecklist((prev) => [
      ...prev,
      {
        id: `chk-custom-${Date.now()}`,
        title,
        status: "Confirmed",
        checked: false,
        notes: "Added manually",
        user_edited: true,
      },
    ]);
    setNewChecklistTitle("");
  }

  function updateQuestion(id, patch) {
    setQuestions((prev) =>
      prev.map((q) => (q.id === id ? { ...q, ...patch, user_edited: true } : q))
    );
  }

  function deleteQuestion(id) {
    setQuestions((prev) => prev.filter((q) => q.id !== id));
  }

  function addQuestion(e) {
    e.preventDefault();
    const text = newQuestionText.trim();
    if (!text) return;
    setQuestions((prev) => [
      ...prev,
      {
        id: `q-custom-${Date.now()}`,
        priority: newQuestionPrio,
        question: text,
        rationale: "Added manually by user.",
        related_item_id: null,
        selected: true,
        user_edited: true,
      },
    ]);
    setNewQuestionText("");
  }

  async function copyToClipboard(key, text) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((curr) => (curr === key ? "" : curr)), 2000);
    } catch {
      setErrorMsg("Clipboard access was blocked by the browser.");
    }
  }

  function downloadBriefTxt() {
    if (!analysis) return;
    const text = formatFullPackage(analysis.original_text, briefSections, checklist, questions);
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "project-brief-draft.txt";
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleSaveDraftLocally() {
    if (!analysis) return;
    const projectSec = briefSections.find((s) => s.key === "project");
    const draft = {
      id: `draft-${Date.now()}`,
      savedAt: new Date().toLocaleString(),
      title: projectSec?.content || "Untitled Brief",
      analysis,
      items,
      questions,
      checklist,
      briefSections,
      highlights,
    };
    const next = [draft, ...savedDrafts].slice(0, 10);
    setSavedDrafts(next);
    try {
      localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(next));
      setCopiedKey("saved-draft");
      setTimeout(() => setCopiedKey((curr) => (curr === "saved-draft" ? "" : curr)), 2000);
    } catch {
      setErrorMsg("Could not save draft to browser storage.");
    }
  }

  function loadDraft(draft) {
    setAnalysis(draft.analysis);
    setInputText(draft.analysis.original_text);
    setItems(draft.items);
    setQuestions(draft.questions);
    setChecklist(draft.checklist);
    setBriefSections(draft.briefSections);
    setHighlights(draft.highlights || []);
    setIsEditingInput(false);
    setShowDrafts(false);
    setNeedsBriefSync(false);
  }

  function deleteDraft(id) {
    const next = savedDrafts.filter((d) => d.id !== id);
    setSavedDrafts(next);
    try {
      localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }

  function handleNewAnalysis() {
    setAnalysis(null);
    setItems([]);
    setQuestions([]);
    setChecklist([]);
    setBriefSections([]);
    setHighlights([]);
    setIsEditingInput(true);
    setInputText("");
    setErrorMsg("");
    setNeedsBriefSync(false);
  }

  const modeBadge = useMemo(() => {
    if (!analysis) return null;
    if (analysis.analysis_mode === "gemini") {
      return { cls: "mode-pill gemini", label: `Gemini (${analysis.model_used || "AI"}) + Guard` };
    }
    if (analysis.analysis_mode === "cached") {
      return { cls: "mode-pill fallback", label: "Demo Baseline (Cached) + Guard" };
    }
    return { cls: "mode-pill fallback", label: "Rule-Based Fallback + Guard" };
  }, [analysis]);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <div className="brand-mark" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                <rect x="4" y="3" width="16" height="18" rx="3" stroke="white" strokeWidth="2.2" />
                <path d="M8 8h8M8 12h6M8 16h4" stroke="white" strokeWidth="2.2" strokeLinecap="round" />
                <circle cx="16.5" cy="16.5" r="2.2" fill="#6ee7b7" />
              </svg>
            </div>
            <div>
              <div className="brand-title-row">
                <span className="brand-title">BriefReady</span>
                <span className="brand-badge">ByteForge</span>
              </div>
              <div className="brand-subtitle">From Unclear Requests to Clear Project Briefs</div>
            </div>
          </div>

          <div className="topbar-actions">
            {modeBadge && (
              <span className={modeBadge.cls}>
                <span className="mode-dot" />
                {modeBadge.label}
              </span>
            )}

            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setShowDrafts((v) => !v)}
              title="Optional local browser drafts (nothing is saved automatically)"
            >
              <Bookmark size={15} />
              Saved Drafts ({savedDrafts.length})
            </button>

            {analysis && (
              <>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={handleSaveDraftLocally}
                >
                  {copiedKey === "saved-draft" ? <Check size={15} /> : <Bookmark size={15} />}
                  {copiedKey === "saved-draft" ? "Saved Locally" : "Save Draft Locally"}
                </button>
                <button type="button" className="btn btn-ghost" onClick={handleNewAnalysis}>
                  <RotateCcw size={15} />
                  New analysis
                </button>
              </>
            )}
          </div>
        </div>

        {!analysis && (
          <div className="hero-strip">
            <div className="hero-strip-text">
              <strong>No guessing before quoting.</strong> Separate verified client facts from vague wording and missing decisions.
            </div>
            <div className="hero-pills">
              <span className="hero-chip"><ShieldCheck size={13} /> Quoted Evidence</span>
              <span className="hero-chip"><AlertTriangle size={13} /> Vague Word Flags</span>
              <span className="hero-chip"><ListChecks size={13} /> Editable Brief &amp; Questions</span>
            </div>
          </div>
        )}
      </header>

      <div className="workflow-ribbon">
        <div className="workflow-ribbon-inner">
          <div className="workflow-steps" aria-label="Product workflow">
            <span className={`wf-step ${inputText.trim() ? "done" : ""}`}>
              <span className="wf-num">1</span> Paste Client Message
            </span>
            <span className="wf-sep">→</span>
            <span className={`wf-step ${analysis ? "done" : ""}`}>
              <span className="wf-num">2</span> Verify Facts vs. Gaps
            </span>
            <span className="wf-sep">→</span>
            <span className={`wf-step ${analysis ? "done" : ""}`}>
              <span className="wf-num">3</span> Edit Brief &amp; Checklist
            </span>
            <span className="wf-sep">→</span>
            <span className={`wf-step ${copiedKey ? "done" : ""}`}>
              <span className="wf-num">4</span> Copy Questions to Client
            </span>
          </div>
          <span className="guard-badge-inline">
            <ShieldCheck size={14} />
            No-Invention Rule: Only quoted phrases become Confirmed
          </span>
        </div>
      </div>

      <main className="main-container">
        {showDrafts && (
          <section className="drafts-drawer fade-in" aria-label="Locally saved drafts">
            <div className="panel-header">
              <div>
                <div className="panel-eyebrow">Optional Local Browser Drafts</div>
                <div style={{ fontSize: "0.82rem", color: "var(--text-secondary)" }}>
                  BriefReady does not store requests on any server. Drafts appear here only when you click “Save Draft Locally”.
                </div>
              </div>
              <button
                type="button"
                className="btn btn-ghost-dark"
                onClick={() => setShowDrafts(false)}
              >
                Close
              </button>
            </div>
            {savedDrafts.length === 0 ? (
              <div style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>
                No locally saved drafts yet.
              </div>
            ) : (
              <div className="req-list">
                {savedDrafts.map((d) => (
                  <div
                    key={d.id}
                    className="item-row"
                    style={{ justifyContent: "space-between", alignItems: "center" }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: "0.9rem" }}>{d.title}</div>
                      <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                        Saved {d.savedAt}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: "0.4rem" }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: "0.3rem 0.65rem", fontSize: "0.8rem" }}
                        onClick={() => loadDraft(d)}
                      >
                        Load
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost-dark"
                        onClick={() => deleteDraft(d.id)}
                        aria-label="Delete draft"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        <div className="workspace-grid">
          {/* LEFT PANEL */}
          <section className="panel panel-sticky">
            <div className="panel-header">
              <span className="panel-eyebrow">
                {analysis && !isEditingInput ? "Original Request (Preserved)" : "Client Request Input"}
              </span>
              {analysis && (
                <button
                  type="button"
                  className="btn btn-ghost-dark"
                  onClick={() => setIsEditingInput((v) => !v)}
                >
                  {isEditingInput ? "View Preserved" : "Edit Request"}
                </button>
              )}
            </div>

            {(!analysis || isEditingInput) && (
              <>
                <div style={{ fontSize: "0.79rem", color: "var(--text-muted)", marginBottom: "0.48rem" }}>
                  Try a sample client message:
                </div>
                <div className="sample-grid">
                  {samples.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className={`sample-card-btn ${inputText === s.text ? "selected" : ""}`}
                      onClick={() => {
                        setInputText(s.text);
                        setErrorMsg("");
                      }}
                    >
                      <span className="sample-card-left">
                        <span className="sample-icon-box">{sampleIcon(s.id)}</span>
                        <span className="sample-card-title">{s.label}</span>
                      </span>
                      <span className="sample-card-tag">{s.tag}</span>
                    </button>
                  ))}
                </div>

                <textarea
                  className="request-textarea"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder='Paste a short chat or email message, e.g. "Build a modern website quickly for my clothing business. It should have payment options and look professional."'
                  aria-label="Client project request"
                />

                <button
                  type="button"
                  className="btn btn-primary btn-full"
                  style={{ marginTop: "0.8rem" }}
                  disabled={loading || inputText.trim().length < 3}
                  onClick={() => runAnalysis(inputText)}
                >
                  <FileSearch size={17} />
                  {loading ? "Analyzing request..." : "Analyse request"}
                </button>
              </>
            )}

            {analysis && !isEditingInput && (
              <div className="fade-in">
                <div className="source-window">
                  <div className="source-window-bar">
                    <div className="source-dots" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                    </div>
                    <span>VERBATIM SOURCE • READ-ONLY</span>
                  </div>
                  <div className="preserved-box" aria-label="Preserved original client request">
                    {renderHighlightedText(analysis.original_text, highlights)}
                  </div>
                </div>

                <div className="legend-row">
                  <span>
                    <span className="legend-dot" style={{ background: "#6ee7b7" }} />
                    Explicitly stated (Confirmed)
                  </span>
                  <span>
                    <span className="legend-dot" style={{ background: "#fcd34d" }} />
                    Vague / unclear wording
                  </span>
                </div>

                {analysis.vague_terms_found && analysis.vague_terms_found.length > 0 && (
                  <div className="vague-chip-row">
                    <span style={{ fontSize: "0.74rem", fontWeight: 600, color: "var(--text-muted)" }}>
                      Vague words flagged:
                    </span>
                    {analysis.vague_terms_found.map((term) => (
                      <span key={term} className="vague-chip">
                        “{term}”
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {errorMsg && (
              <div className="notice-card notice-danger" role="alert">
                <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: "2px" }} />
                <div>{errorMsg}</div>
              </div>
            )}

            {(liveSensitiveWarnings.length > 0 || (analysis?.sensitive_warnings?.length ?? 0) > 0) && (
              <div className="notice-card notice-danger">
                <ShieldAlert size={16} style={{ flexShrink: 0, marginTop: "2px" }} />
                <div>
                  <strong>Sensitive data notice:</strong>{" "}
                  {(liveSensitiveWarnings[0] || analysis?.sensitive_warnings?.[0])}
                </div>
              </div>
            )}

            <div className="notice-card notice-amber">
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: "2px" }} />
              <div>
                <strong>Check before pasting:</strong> remove passwords, payment data and personal
                details. AI results are a draft and need your review before sending.
              </div>
            </div>

            {analysis && (
              <div className="notice-card notice-info">
                <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: "2px" }} />
                <div>
                  <strong>Verification engine:</strong> {analysis.mode_notice}
                  {analysis.guard_downgrades > 0 && (
                    <div style={{ marginTop: "0.25rem", fontWeight: 600 }}>
                      Guard caught and downgraded {analysis.guard_downgrades} unverified claim(s).
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* RIGHT PANEL */}
          <section className="panel">
            {!analysis ? (
              <div className="hero-empty fade-in">
                <div className="panel-eyebrow">How BriefReady Works</div>
                <h2>Clients talk in chat. Developers need clear details to build.</h2>
                <p style={{ margin: "0 0 0.75rem", color: "var(--text-secondary)", fontSize: "0.94rem" }}>
                  Pick a sample on the left or paste a real client message and click{" "}
                  <strong>Analyse request</strong>. Every confirmed point stays tied to the client’s
                  own words; everything else stays open.
                </p>

                <div className="feature-trio">
                  <div className="feature-tile">
                    <span className="status-pill status-confirmed">Confirmed</span>
                    <h3>Backed by exact words</h3>
                    <p>Every confirmed point quotes the exact phrase from the message. If it isn’t there, we don’t add it.</p>
                  </div>
                  <div className="feature-tile">
                    <span className="status-pill status-unclear">Unclear</span>
                    <h3>Vague words flagged</h3>
                    <p>Words like <em>modern</em>, <em>simple</em>, or <em>quickly</em> get caught before two people picture different things.</p>
                  </div>
                  <div className="feature-tile">
                    <span className="status-pill status-missing">Missing</span>
                    <h3>Open gaps listed</h3>
                    <p>Missing pages, payment methods, deadline, and budget stay “To be confirmed” with questions you can copy and send.</p>
                  </div>
                </div>

                <div className="demo-preview-box">
                  <div className="demo-preview-head">
                    <span>Example transformation</span>
                    <span style={{ color: "var(--indigo-600)" }}>9-stage verification pipeline</span>
                  </div>
                  <div className="demo-preview-grid">
                    <div style={{ fontSize: "0.85rem", color: "var(--text-primary)", background: "#f8fafc", padding: "0.75rem", borderRadius: "9px", border: "1px solid var(--border-subtle)" }}>
                      “Build a <mark className="hl-unclear">modern</mark> <mark className="hl-unclear">website</mark> <mark className="hl-unclear">quickly</mark>{" "}
                      <mark className="hl-confirmed">for my clothing business</mark>…”
                    </div>
                    <ArrowRight size={18} style={{ color: "var(--indigo-600)", justifySelf: "center" }} />
                    <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem", fontSize: "0.8rem" }}>
                      <div><span className="status-pill status-confirmed">Confirmed</span> Website for clothing business</div>
                      <div><span className="status-pill status-unclear">Unclear</span> Meaning of “modern” &amp; “quickly”</div>
                      <div><span className="status-pill status-missing">Missing</span> Pages, payment methods, budget, deadline</div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="fade-in">
                <div className="dashboard-banner">
                  <ClarityRing
                    confirmedPct={counts.confirmedPct}
                    unclearPct={counts.unclearPct}
                    clarityPct={counts.clarityPct}
                  />

                  <div className="kpi-row">
                    <div className="kpi-box kpi-confirmed">
                      <div className="kpi-val">{counts.confirmed}</div>
                      <div className="kpi-label">Confirmed</div>
                    </div>
                    <div className="kpi-box kpi-unclear">
                      <div className="kpi-val">{counts.unclear}</div>
                      <div className="kpi-label">Unclear</div>
                    </div>
                    <div className="kpi-box kpi-missing">
                      <div className="kpi-val">{counts.missing}</div>
                      <div className="kpi-label">Missing</div>
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap" }}>
                    {needsBriefSync && (
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={syncingBrief}
                        onClick={() => syncBriefFromItems(items)}
                      >
                        <RefreshCw size={14} />
                        {syncingBrief ? "Syncing..." : "Sync Brief & Checklist"}
                      </button>
                    )}
                    <button
                      type="button"
                      className={`btn btn-secondary ${copiedKey === "full" ? "btn-copied" : ""}`}
                      onClick={() =>
                        copyToClipboard(
                          "full",
                          formatFullPackage(
                            analysis.original_text,
                            briefSections,
                            checklist,
                            questions
                          )
                        )
                      }
                    >
                      {copiedKey === "full" ? <Check size={15} /> : <ClipboardCopy size={15} />}
                      {copiedKey === "full" ? "Copied Full Package!" : "Copy Full Package"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={downloadBriefTxt}
                      title="Download full brief, checklist, and questions as a .txt file"
                    >
                      <Download size={15} />
                    </button>
                  </div>
                </div>

                <div className="tab-strip" role="tablist">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "items"}
                    className={`tab-btn ${activeTab === "items" ? "active" : ""}`}
                    onClick={() => setActiveTab("items")}
                  >
                    <CheckCircle2 size={15} />
                    Analysis
                    <span className="tab-count">{items.length}</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "brief"}
                    className={`tab-btn ${activeTab === "brief" ? "active" : ""}`}
                    onClick={() => setActiveTab("brief")}
                  >
                    <FileText size={15} />
                    Editable Brief
                    <span className="tab-count">{briefSections.length}</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "checklist"}
                    className={`tab-btn ${activeTab === "checklist" ? "active" : ""}`}
                    onClick={() => setActiveTab("checklist")}
                  >
                    <ListChecks size={15} />
                    Deliverables
                    <span className="tab-count">{checklist.length}</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "questions"}
                    className={`tab-btn ${activeTab === "questions" ? "active" : ""}`}
                    onClick={() => setActiveTab("questions")}
                  >
                    <HelpCircle size={15} />
                    Client Questions
                    <span className="tab-count">{questions.length}</span>
                  </button>
                </div>

                {/* TAB 1: THREE-WAY CLASSIFICATION */}
                {activeTab === "items" && (
                  <div className="fade-in">
                    <div className="filter-bar">
                      <div className="filter-pills">
                        {["All", "Confirmed", "Unclear", "Missing"].map((f) => (
                          <button
                            key={f}
                            type="button"
                            className={`filter-pill ${statusFilter === f ? "active" : ""}`}
                            onClick={() => setStatusFilter(f)}
                          >
                            {f}
                          </button>
                        ))}
                      </div>
                      <span style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
                        Edit titles or override status when the client clarifies
                      </span>
                    </div>

                    <div className="req-list">
                      {filteredItems.map((item) => {
                        const borderCls =
                          item.status === "Confirmed"
                            ? "border-confirmed"
                            : item.status === "Unclear"
                            ? "border-unclear"
                            : "border-missing";
                        const selectCls =
                          item.status === "Confirmed"
                            ? "status-confirmed"
                            : item.status === "Unclear"
                            ? "status-unclear"
                            : "status-missing";

                        return (
                          <div key={item.id} className={`req-card ${borderCls}`}>
                            <div className="req-card-top">
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}>
                                  <input
                                    type="text"
                                    className="req-title-input"
                                    value={item.title}
                                    onChange={(e) => updateItem(item.id, { title: e.target.value })}
                                    aria-label="Requirement title"
                                  />
                                  {item.user_edited && <span className="badge-edited">Edited</span>}
                                </div>
                              </div>

                              <div className="req-controls">
                                <select
                                  className={`status-select ${selectCls}`}
                                  value={item.status}
                                  onChange={(e) => updateItem(item.id, { status: e.target.value })}
                                  aria-label={`Status for ${item.title}`}
                                >
                                  <option value="Confirmed">Confirmed</option>
                                  <option value="Unclear">Unclear</option>
                                  <option value="Missing">Missing</option>
                                </select>
                                <button
                                  type="button"
                                  className="btn btn-ghost-dark"
                                  onClick={() => deleteItem(item.id)}
                                  aria-label="Remove item"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </div>

                            <div className="req-meta">
                              {item.category && <span className="category-tag">{item.category}</span>}
                              {item.source_phrase ? (
                                <span>
                                  Evidence:{" "}
                                  <span className="evidence-quote">“{item.source_phrase}”</span>
                                </span>
                              ) : (
                                <span style={{ color: "var(--text-muted)" }}>
                                  Not mentioned in the request
                                </span>
                              )}
                              {item.explanation && (
                                <div style={{ marginTop: "0.28rem", color: "var(--text-muted)" }}>
                                  {item.explanation}
                                </div>
                              )}
                              {item.downgraded_reason && (
                                <div className="badge-guard">{item.downgraded_reason}</div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <form
                      onSubmit={addCustomItem}
                      style={{
                        display: "flex",
                        gap: "0.5rem",
                        marginTop: "0.95rem",
                        flexWrap: "wrap",
                      }}
                    >
                      <input
                        type="text"
                        value={newItemTitle}
                        onChange={(e) => setNewItemTitle(e.target.value)}
                        placeholder="Add a requirement or open decision manually..."
                        style={{
                          flex: "1 1 220px",
                          padding: "0.52rem 0.78rem",
                          borderRadius: "8px",
                          border: "1px solid var(--border-strong)",
                          fontSize: "0.85rem",
                        }}
                      />
                      <select
                        value={newItemStatus}
                        onChange={(e) => setNewItemStatus(e.target.value)}
                        style={{
                          padding: "0.52rem 0.65rem",
                          borderRadius: "8px",
                          border: "1px solid var(--border-strong)",
                          fontSize: "0.85rem",
                        }}
                      >
                        <option value="Confirmed">Confirmed</option>
                        <option value="Unclear">Unclear</option>
                        <option value="Missing">Missing</option>
                      </select>
                      <button type="submit" className="btn btn-secondary">
                        <Plus size={15} />
                        Add Item
                      </button>
                    </form>
                  </div>
                )}

                {/* TAB 2: EDITABLE STRUCTURED BRIEF */}
                {activeTab === "brief" && (
                  <div className="fade-in">
                    <div className="filter-bar">
                      <span style={{ fontSize: "0.82rem", color: "var(--text-secondary)" }}>
                        Built from <strong>Confirmed</strong> items only. Open items stay marked{" "}
                        <strong>To be confirmed</strong>. Click any field to edit.
                      </span>
                      <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap" }}>
                        <button
                          type="button"
                          className="btn btn-ghost-dark"
                          disabled={syncingBrief}
                          onClick={handleResetBriefSections}
                        >
                          <RefreshCw size={13} />
                          Regenerate from Items
                        </button>
                        <button
                          type="button"
                          className={`btn btn-primary ${copiedKey === "brief" ? "btn-copied" : ""}`}
                          onClick={() =>
                            copyToClipboard(
                              "brief",
                              formatBriefText(briefSections, analysis.original_text)
                            )
                          }
                        >
                          {copiedKey === "brief" ? <Check size={14} /> : <ClipboardCopy size={14} />}
                          {copiedKey === "brief" ? "Copied Brief!" : "Copy Brief"}
                        </button>
                      </div>
                    </div>

                    <div className="brief-doc">
                      <div className="brief-doc-header">
                        <strong style={{ fontSize: "0.86rem", color: "var(--navy-900)" }}>
                          Project Brief Draft
                        </strong>
                        <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                          Green dot = Confirmed • Amber dot = Open / To be confirmed
                        </span>
                      </div>
                      {briefSections.map((sec) => (
                        <div key={sec.key} className="brief-row">
                          <div className="brief-label">
                            <span>
                              {sec.label}
                              {sec.user_edited && <span className="badge-edited">Edited</span>}
                            </span>
                            <span
                              className={`brief-dot ${sec.has_open_items ? "open" : "confirmed"}`}
                              title={sec.has_open_items ? "Contains open / unconfirmed details" : "Confirmed"}
                            />
                          </div>
                          <div className="brief-value">
                            <textarea
                              className={`brief-textarea ${sec.has_open_items ? "open-text" : ""}`}
                              rows={sec.content.includes("\n") ? 3 : 2}
                              value={sec.content}
                              onChange={(e) => updateBriefSection(sec.key, e.target.value)}
                              aria-label={sec.label}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* TAB 3: DELIVERABLES CHECKLIST */}
                {activeTab === "checklist" && (
                  <div className="fade-in">
                    <div className="filter-bar">
                      <span style={{ fontSize: "0.82rem", color: "var(--text-secondary)" }}>
                        Track confirmed deliverables vs. open scope items.
                      </span>
                      <button
                        type="button"
                        className={`btn btn-primary ${copiedKey === "checklist" ? "btn-copied" : ""}`}
                        onClick={() =>
                          copyToClipboard("checklist", formatChecklistText(checklist))
                        }
                      >
                        {copiedKey === "checklist" ? (
                          <Check size={14} />
                        ) : (
                          <ClipboardCopy size={14} />
                        )}
                        {copiedKey === "checklist" ? "Copied Checklist!" : "Copy Checklist"}
                      </button>
                    </div>

                    <div className="req-list">
                      {checklist.map((item) => (
                        <div key={item.id} className="item-row" style={{ alignItems: "center" }}>
                          <input
                            type="checkbox"
                            checked={item.checked}
                            onChange={() => toggleChecklist(item.id)}
                            aria-label={`Mark ${item.title} complete`}
                            style={{ width: "18px", height: "18px", cursor: "pointer", accentColor: "#2563eb" }}
                          />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <input
                              type="text"
                              className="req-title-input"
                              value={item.title}
                              onChange={(e) => updateChecklistTitle(item.id, e.target.value)}
                              style={{
                                textDecoration: item.checked ? "line-through" : "none",
                                opacity: item.checked ? 0.65 : 1,
                              }}
                            />
                            {item.notes && (
                              <div style={{ fontSize: "0.76rem", color: "var(--text-muted)" }}>
                                {item.notes}
                              </div>
                            )}
                          </div>
                          <span
                            className={`status-pill ${
                              item.status === "Confirmed" ? "status-confirmed" : "status-open"
                            }`}
                          >
                            {item.status}
                          </span>
                          <button
                            type="button"
                            className="btn btn-ghost-dark"
                            onClick={() => deleteChecklistItem(item.id)}
                            aria-label="Delete deliverable"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))}
                    </div>

                    <form
                      onSubmit={addChecklistItem}
                      style={{ display: "flex", gap: "0.5rem", marginTop: "0.95rem" }}
                    >
                      <input
                        type="text"
                        value={newChecklistTitle}
                        onChange={(e) => setNewChecklistTitle(e.target.value)}
                        placeholder="Add deliverable item..."
                        style={{
                          flex: 1,
                          padding: "0.52rem 0.78rem",
                          borderRadius: "8px",
                          border: "1px solid var(--border-strong)",
                          fontSize: "0.85rem",
                        }}
                      />
                      <button type="submit" className="btn btn-secondary">
                        <Plus size={15} />
                        Add Deliverable
                      </button>
                    </form>
                  </div>
                )}

                {/* TAB 4: PRIORITISED CLIENT QUESTIONS */}
                {activeTab === "questions" && (
                  <div className="fade-in">
                    <div className="filter-bar">
                      <span style={{ fontSize: "0.82rem", color: "var(--text-secondary)" }}>
                        Ordered by scope, cost, and timeline impact. Select questions to copy into chat or email.
                      </span>
                      <button
                        type="button"
                        className={`btn btn-primary ${copiedKey === "questions" ? "btn-copied" : ""}`}
                        disabled={selectedQuestionsCount === 0}
                        onClick={() =>
                          copyToClipboard("questions", messagePreview)
                        }
                      >
                        {copiedKey === "questions" ? (
                          <Check size={14} />
                        ) : (
                          <ClipboardCopy size={14} />
                        )}
                        {copiedKey === "questions"
                          ? "Copied Questions!"
                          : `Copy Selected (${selectedQuestionsCount})`}
                      </button>
                    </div>

                    <div className="req-list">
                      {questions.map((q) => (
                        <div key={q.id} className="item-row">
                          <input
                            type="checkbox"
                            checked={q.selected}
                            onChange={(e) =>
                              updateQuestion(q.id, { selected: e.target.checked })
                            }
                            aria-label="Include question when copying"
                            style={{ width: "18px", height: "18px", marginTop: "4px", cursor: "pointer", accentColor: "#2563eb" }}
                          />
                          <select
                            value={q.priority}
                            onChange={(e) => updateQuestion(q.id, { priority: e.target.value })}
                            className={`priority-badge prio-${q.priority}`}
                            style={{ border: "none", cursor: "pointer" }}
                            aria-label="Question priority"
                          >
                            <option value="High">High</option>
                            <option value="Medium">Medium</option>
                            <option value="Low">Low</option>
                          </select>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <textarea
                              className="brief-textarea"
                              rows={2}
                              value={q.question}
                              onChange={(e) => updateQuestion(q.id, { question: e.target.value })}
                              aria-label="Clarification question"
                              style={{ padding: "0.18rem 0.35rem", fontWeight: 500 }}
                            />
                            {q.rationale && (
                              <div style={{ fontSize: "0.76rem", color: "var(--text-muted)", paddingLeft: "0.35rem" }}>
                                Impact: {q.rationale}
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            className="btn btn-ghost-dark"
                            onClick={() => deleteQuestion(q.id)}
                            aria-label="Remove question"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))}
                    </div>

                    <form
                      onSubmit={addQuestion}
                      style={{
                        display: "flex",
                        gap: "0.5rem",
                        marginTop: "0.95rem",
                        flexWrap: "wrap",
                      }}
                    >
                      <input
                        type="text"
                        value={newQuestionText}
                        onChange={(e) => setNewQuestionText(e.target.value)}
                        placeholder="Add a custom question for the client..."
                        style={{
                          flex: "1 1 240px",
                          padding: "0.52rem 0.78rem",
                          borderRadius: "8px",
                          border: "1px solid var(--border-strong)",
                          fontSize: "0.85rem",
                        }}
                      />
                      <select
                        value={newQuestionPrio}
                        onChange={(e) => setNewQuestionPrio(e.target.value)}
                        style={{
                          padding: "0.52rem 0.65rem",
                          borderRadius: "8px",
                          border: "1px solid var(--border-strong)",
                          fontSize: "0.85rem",
                        }}
                      >
                        <option value="High">High</option>
                        <option value="Medium">Medium</option>
                        <option value="Low">Low</option>
                      </select>
                      <button type="submit" className="btn btn-secondary">
                        <Plus size={15} />
                        Add Question
                      </button>
                    </form>

                    {messagePreview && (
                      <div className="message-preview-card">
                        <div style={{ display: "flex", alignItems: "center", gap: "0.45rem", fontSize: "0.8rem", fontWeight: 700, color: "var(--navy-900)" }}>
                          <MessageSquare size={14} style={{ color: "var(--indigo-600)" }} />
                          Ready-to-send message preview
                        </div>
                        <div className="message-preview-body">{messagePreview}</div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </main>

      <footer className="footer">
        <strong>BriefReady</strong> — Built by Velaga Venkata Meghan &amp; Kurapati Sonika (Team ByteForge, SRM IST).
        BriefReady helps you ask better questions; it does not write contracts, give legal advice, set prices, or promise timelines.
      </footer>
    </div>
  );
}
