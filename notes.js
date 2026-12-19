// Entries, tags, formatting helpers and transcript-file parsing.

export const TAGS = {
  decision:  { label: "Decision",  icon: "✔" },
  action:    { label: "Action",    icon: "☑" },
  question:  { label: "Question",  icon: "?" },
  important: { label: "Important", icon: "★" },
};
export const TAG_KEYS = Object.keys(TAGS);

export const uid = () =>
  crypto.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function fmtTime(sec) {
  sec = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  const p = (n) => String(n).padStart(2, "0");
  return h ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`;
}

/** type: "speech" (transcript line) | "note" (typed by the user) */
export function makeEntry({ t = 0, text = "", speaker = "", type = "speech", tag = null }) {
  return { id: uid(), t, text: text.trim(), speaker, type, tag };
}

/**
 * Parses plain text, WebVTT or SRT transcripts.
 * Understands "[00:12:30] Name: text", "Name: text" and <v Name>text</v> lines.
 */
export function parseTranscript(raw) {
  const out = [];
  let t = 0;
  const toSec = (h, m, s) => (+h || 0) * 3600 + +m * 60 + +s;

  for (let line of raw.replace(/\r/g, "").split("\n")) {
    line = line.trim();
    if (!line || /^WEBVTT/i.test(line) || /^NOTE\b/.test(line) || /^\d+$/.test(line)) continue;

    const cue = line.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})[.,]\d+\s*-->/);
    if (cue) { t = toSec(cue[1], cue[2], cue[3]); continue; }

    let text = line;
    const stamp = line.match(/^\[?(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\]?\s*[-–]?\s*/);
    if (stamp) { t = toSec(stamp[1], stamp[2], stamp[3]); text = line.slice(stamp[0].length); }

    let speaker = "";
    const voice = text.match(/^<v\s+([^>]+)>/);
    if (voice) {
      speaker = voice[1].trim();
    } else {
      const sp = text.match(/^([\p{L}][\p{L}\p{N} .'’-]{0,30}):\s+(.+)$/u);
      if (sp) { speaker = sp[1].trim(); text = sp[2]; }
    }
    text = text.replace(/<[^>]+>/g, "").trim();
    if (text) out.push(makeEntry({ t, text, speaker }));
  }
  return out;
}
