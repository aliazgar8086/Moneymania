// Markdown rendering and export helpers.

import { esc } from "./notes.js";

export function download(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

const inline = (s) =>
  esc(s)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[\s(])_(.+?)_(?=[\s).,;:]|$)/g, "$1<em>$2</em>")
    .replace(/`(.+?)`/g, "<code>$1</code>");

/** Tiny Markdown renderer: headings, lists, tables, bold/italic, paragraphs. */
export function mdToHtml(md) {
  const lines = md.split("\n");
  const out = [];
  const cells = (r) => r.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
  const isBullet = (l) => /^\s*[-*]\s+/.test(l);
  const isNum = (l) => /^\s*\d+\.\s+/.test(l);
  let i = 0;

  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }

    const h = l.match(/^(#{1,3})\s+(.*)/);
    if (h) { out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); i++; continue; }

    if (l.trim().startsWith("|")) {
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) rows.push(lines[i++]);
      const head = cells(rows[0]);
      const body = rows.slice(2).map(cells);
      out.push(
        `<table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>` +
        body.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("") +
        `</tbody></table>`
      );
      continue;
    }

    if (isBullet(l) || isNum(l)) {
      const test = isBullet(l) ? isBullet : isNum;
      const tag = isBullet(l) ? "ul" : "ol";
      const items = [];
      while (i < lines.length && test(lines[i])) items.push(lines[i++].replace(/^\s*(?:[-*]|\d+\.)\s+/, ""));
      out.push(`<${tag}>${items.map((x) => `<li>${inline(x)}</li>`).join("")}</${tag}>`);
      continue;
    }

    const p = [l];
    i++;
    while (i < lines.length && lines[i].trim() &&
      !/^(#{1,3}\s|\||\s*[-*]\s|\s*\d+\.\s)/.test(lines[i])) p.push(lines[i++]);
    out.push(`<p>${p.map(inline).join("<br>")}</p>`);
  }
  return out.join("\n");
}

/** Word-compatible export (HTML saved as .doc opens in Word, Pages, LibreOffice). */
export function exportWord(bodyHtml, title, filename) {
  const html = `<html><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>body{font-family:Calibri,Arial,sans-serif;font-size:11pt}
h2{color:#3b2fb3;border-bottom:1px solid #ccc}
table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:4px 8px;text-align:left}
th{background:#eee}</style></head><body>${bodyHtml}</body></html>`;
  download(new Blob(["\ufeff", html], { type: "application/msword" }), filename);
}

/** Plain-text, email-ready version of the minutes. */
export function emailText(md) {
  let prevTable = false;
  const body = [];
  for (const raw of md.split("\n")) {
    const l = raw.trim();
    if (l.startsWith("|")) {
      if (!prevTable) { prevTable = true; continue; }       // table header row
      if (/^\|\s*-+/.test(l)) continue;                      // separator row
      body.push("  • " + l.replace(/^\||\|$/g, "").split("|").map((c) => c.trim()).join(" — "));
      continue;
    }
    prevTable = false;
    if (/^#\s/.test(l)) body.push(l.replace(/^#\s+/, ""));
    else if (/^##\s/.test(l)) body.push("", l.replace(/^#+\s+/, "").toUpperCase());
    else if (/^###\s/.test(l)) body.push("", l.replace(/^#+\s+/, ""));
    else body.push(raw.replace(/\*\*(.+?)\*\*/g, "$1").replace(/(^|\s)_(.+?)_(?=\s|$|[.,)])/g, "$1$2"));
  }
  return `Hi all,\n\nPlease find the minutes of our meeting below.\n\n${body.join("\n").trim()}\n\nPlease reply with any corrections.\n\nThanks`;
}
