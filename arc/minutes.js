// Builds the Minutes of Meeting (Markdown) from a meeting record.

import { fmtTime } from "./notes.js";

const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const cell = (s) => String(s ?? "").replace(/\|/g, "/").replace(/\s*\n\s*/g, " ").trim() || "—";

const ACTION_RE =
  /\b(action item|to-?do|follow[- ]?up|i'll|i will|we will|we'll|will (?:send|share|prepare|update|review|check|create|schedule|finish|complete|submit|draft|fix|look into)|can you|could you|please (?:send|share|prepare|update|review|check|create|schedule|finish|complete|submit)|assigned to|needs? to|should (?:send|share|prepare|update|review))\b/i;

const MONTH = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*";
const DUE_RE = new RegExp(
  String.raw`\b(?:by|before|until|on)\s+((?:next\s+)?(?:mon|tues?|wednes|thurs?|fri|satur|sun)day|tomorrow|tonight|end of (?:the )?(?:day|week|month)|eod|eow|next week|next month|\d{1,2}(?:st|nd|rd|th)?(?:\s+of)?\s+${MONTH}|${MONTH}\s+\d{1,2}(?:st|nd|rd|th)?|\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?)\b`,
  "i"
);

export function durText(sec) {
  if (!sec) return "—";
  const m = Math.round(sec / 60);
  if (m < 1) return "< 1 min";
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`;
}

export function findOwner(text, speaker, attendees) {
  for (const a of attendees) {
    const first = a.split(/\s+/)[0];
    if (first && new RegExp(`\\b${reEsc(first)}\\b`, "i").test(text)) return a;
  }
  if (speaker && /\b(i'll|i will|i can take|i am going to|i'm going to)\b/i.test(text)) return speaker;
  return "—";
}

export function findDue(text) {
  const m = text.match(DUE_RE);
  return m ? m[1] : "—";
}

const toAction = (e, attendees) => ({
  task: e.text,
  owner: findOwner(e.text, e.speaker, attendees),
  due: findDue(e.text),
});

/** Untagged transcript lines that look like commitments (rule-based). */
export function detectActions(entries, attendees) {
  return entries
    .filter((e) => e.type === "speech" && !e.tag && e.text.length >= 15 && ACTION_RE.test(e.text))
    .slice(0, 15)
    .map((e) => toAction(e, attendees));
}

export function transcriptSection(m) {
  const lines = m.entries.map((e) => {
    const who = e.speaker ? ` ${e.speaker}:` : e.type === "note" ? " Note:" : "";
    return `- **[${fmtTime(e.t)}]${who}** ${e.text}`;
  });
  return ["## Full transcript", "", ...(lines.length ? lines : ["_No transcript recorded._"])].join("\n");
}

export function buildMinutes(m, { transcript = false } = {}) {
  const d = new Date(m.startedAt);
  const date = d.toLocaleDateString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  const time = d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  const by = (tag) => m.entries.filter((e) => e.tag === tag);
  const stamp = (e) => `_(${fmtTime(e.t)}${e.speaker ? ", " + e.speaker : ""})_`;
  const L = [];

  L.push(`# ${m.title}`, "");
  L.push(`**Date:** ${date}`, `**Time:** ${time}`, `**Duration:** ${durText(m.duration)}`);
  L.push(`**Attendees:** ${m.attendees.length ? m.attendees.join(", ") : "—"}`, "");

  if (m.agenda.length) {
    L.push("## Agenda", "");
    m.agenda.forEach((a, i) => L.push(`${i + 1}. ${m.agendaDone?.[i] ? "✓ " : ""}${a}`));
    L.push("");
  }

  L.push("## Discussion summary", "");
  const key = m.entries.filter((e) => e.tag === "important" || (e.type === "note" && !e.tag));
  if (key.length) {
    key.forEach((e) => L.push(`- ${e.tag === "important" ? "**Important:** " : ""}${e.text} ${stamp(e)}`));
  } else {
    L.push("_Write a short summary of the discussion here._");
  }
  L.push("");

  L.push("## Decisions", "");
  const decisions = by("decision");
  if (decisions.length) decisions.forEach((e) => L.push(`- ${e.text} ${stamp(e)}`));
  else L.push("_No decisions recorded._");
  L.push("");

  L.push("## Action items", "");
  const actions = by("action").map((e) => toAction(e, m.attendees));
  if (actions.length) {
    L.push("| Task | Owner | Due | Status |", "|---|---|---|---|");
    actions.forEach((a) => L.push(`| ${cell(a.task)} | ${cell(a.owner)} | ${cell(a.due)} | Open |`));
  } else {
    L.push("_No action items were tagged._");
  }
  const suggested = detectActions(m.entries, m.attendees);
  if (suggested.length) {
    L.push("", "### Suggested action items (auto-detected, please verify)", "");
    L.push("| Task | Owner | Due | Status |", "|---|---|---|---|");
    suggested.forEach((a) => L.push(`| ${cell(a.task)} | ${cell(a.owner)} | ${cell(a.due)} | To confirm |`));
  }
  L.push("");

  L.push("## Open questions", "");
  const qs = by("question");
  if (qs.length) qs.forEach((e) => L.push(`- ${e.text} ${stamp(e)}`));
  else L.push("_No open questions._");
  L.push("");

  L.push("## Next meeting", "", "_To be scheduled._", "");
  L.push("_Minutes generated with MeetingScribe._");

  if (transcript) L.push("", transcriptSection(m));
  return L.join("\n");
}
