/**
 * Client-side sensitive data check (mirrors backend verifier without sending or storing data)
 * and clean plain-text / Markdown formatters for one-click copy.
 */

export function detectSensitivePatterns(text) {
  if (!text) return [];
  const warnings = [];
  if (/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(text)) {
    warnings.push("Possible email address detected. Remove personal contact details before sharing.");
  }
  if (/(?:\+?\d[\d\s\-()]{7,}\d)/.test(text)) {
    warnings.push("Possible phone or account number detected. Avoid pasting real customer identifiers.");
  }
  if (/\b(?:AIza[0-9A-Za-z\-_]{20,}|sk-[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,}|Bearer\s+[A-Za-z0-9\-._~+/]+=*)\b/.test(text)) {
    warnings.push("Possible API key or token detected. Remove secrets immediately.");
  }
  if (/\b(?:password|passcode|otp|cvv|pin)\s*[:=]\s*\S+/i.test(text)) {
    warnings.push("Possible password or credential field detected.");
  }
  return warnings;
}

export function formatBriefText(briefSections, originalText) {
  const lines = ["PROJECT BRIEF (Draft — Prepared with BriefReady)", ""];
  for (const sec of briefSections) {
    lines.push(`${sec.label}:`);
    lines.push(sec.content);
    lines.push("");
  }
  if (originalText) {
    lines.push("---");
    lines.push("Original Client Request (Verbatim):");
    lines.push(`"${originalText.trim()}"`);
  }
  return lines.join("\n").trim();
}

export function formatChecklistText(checklist) {
  const lines = ["DELIVERABLES CHECKLIST", ""];
  for (const item of checklist) {
    const box = item.checked ? "[x]" : "[ ]";
    lines.push(`${box} ${item.title} (${item.status})`);
  }
  return lines.join("\n").trim();
}

export function formatQuestionsText(questions) {
  const selected = questions.filter((q) => q.selected);
  if (selected.length === 0) return "";
  const lines = [
    "Hi! Thanks for sharing your project idea. Before we finalize scope, timeline, and pricing, could you please clarify a few points?",
    "",
  ];
  selected.forEach((q, idx) => {
    lines.push(`${idx + 1}. [${q.priority}] ${q.question}`);
  });
  lines.push("");
  lines.push("Once you share these details, I can send over a confirmed plan and estimate.");
  return lines.join("\n");
}

export function formatFullPackage(originalText, briefSections, checklist, questions) {
  const parts = [
    formatBriefText(briefSections, originalText),
    "",
    "---",
    "",
    formatChecklistText(checklist),
  ];
  const qText = formatQuestionsText(questions);
  if (qText) {
    parts.push("", "---", "", "CLARIFICATION QUESTIONS TO SEND", "", qText);
  }
  return parts.join("\n");
}
