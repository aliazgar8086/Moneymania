import { MeetingCapture } from "./capture.js";
import { Transcriber } from "./transcriber.js";
import { TAGS, TAG_KEYS, makeEntry, parseTranscript, fmtTime, esc, uid } from "./notes.js";
import { buildMinutes, transcriptSection, durText } from "./minutes.js";
import * as store from "./storage.js";
import * as exp from "./export.js";

const $ = (s) => document.querySelector(s);
const views = { setup: $("#setupView"), live: $("#liveView"), review: $("#reviewView") };

let current = null;          // meeting being recorded / reviewed
let capture = null;
let transcriber = null;
let t0 = 0, tickId = 0, rafId = 0, saveTimer = 0, editTimer = 0;
let speaker = "";

const now = () => (performance.now() - t0) / 1000;
const slug = (m) =>
  `${(m.title || "meeting").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "meeting"}-${m.startedAt.slice(0, 10)}`;

function show(name) {
  Object.entries(views).forEach(([k, el]) => (el.hidden = k !== name));
  $("#status").hidden = name !== "live";
  window.scrollTo(0, 0);
}

function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toast.id);
  toast.id = setTimeout(() => el.classList.remove("show"), 4000);
}

/* ====================== SETUP ====================== */
function resetSetup() {
  const tz = new Date().getTimezoneOffset() * 60000;
  $("#when").value = new Date(Date.now() - tz).toISOString().slice(0, 16);
  ["title", "attendees", "agenda"].forEach((id) => ($("#" + id).value = ""));
}
resetSetup();

if (!Transcriber.supported) {
  $("#optTranscribe").checked = false;
  $("#optTranscribe").disabled = true;
  $("#supportNote").textContent =
    "Live transcript needs Chrome or Edge. You can still record audio, type notes, and import a transcript file.";
}
const userLang = navigator.language;
if ([...$("#lang").options].some((o) => o.value === userLang)) $("#lang").value = userLang;

$("#setupForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = e.submitter;
  btn.disabled = true;

  const wantTab = $("#optTab").checked;
  const wantMic = $("#optMic").checked;
  let cap = null;

  if (wantTab || wantMic) {
    cap = new MeetingCapture({ onTabEnded: () => toast("Tab sharing ended. Still recording your microphone.") });
    try {
      const r = await cap.start({ tab: wantTab, mic: wantMic });
      if (wantMic && !r.mic) toast("Microphone unavailable. Recording tab audio only.");
    } catch (err) {
      toast(err.name === "NotAllowedError" ? "Capture was cancelled or blocked." : err.message);
      btn.disabled = false;
      return;
    }
  }
  btn.disabled = false;
  capture = cap;

  const attendees = $("#attendees").value.split(",").map((s) => s.trim()).filter(Boolean);
  const agenda = $("#agenda").value.split("\n").map((s) => s.trim()).filter(Boolean);
  const when = $("#when").value ? new Date($("#when").value) : new Date();

  current = {
    id: uid(),
    title: $("#title").value.trim() || "Untitled meeting",
    startedAt: when.toISOString(),
    duration: 0,
    attendees, agenda,
    agendaDone: agenda.map(() => false),
    entries: [],
    minutesMd: "",
    audio: null,
    hasAudio: false,
    status: "live",
  };

  t0 = performance.now();
  speaker = "";

  if ($("#optTranscribe").checked && Transcriber.supported) {
    transcriber = new Transcriber({
      lang: $("#lang").value,
      onFinal: (text) => addEntry({ text, speaker }),
      onInterim: (t) => ($("#interim").textContent = t),
      onError: (msg) => { toast(msg); $("#txState").textContent = "Transcript off"; },
    });
  }

  initLive();
  show("live");
  transcriber?.start();
  tickId = setInterval(() => ($("#timer").textContent = fmtTime(now())), 500);
  meterLoop();
  scheduleSave();
});

/* ====================== LIVE ====================== */
function initLive() {
  $("#feed").replaceChildren();
  $("#interim").textContent = "";
  $("#noteInput").value = "";
  $("#timer").textContent = "00:00";
  $("#txState").textContent = transcriber ? "● Live transcript on" : "Transcript off";

  $("#speaker").innerHTML = ["", ...current.attendees]
    .map((a) => `<option value="${esc(a)}">${a ? esc(a) : "Unlabelled"}</option>`)
    .join("");

  $("#agendaList").innerHTML = current.agenda.length
    ? current.agenda
        .map((a, i) => `<li><label class="check"><input type="checkbox" data-i="${i}" /> <span>${esc(a)}</span></label></li>`)
        .join("")
    : `<li class="muted small">No agenda items</li>`;

  updateCounts();
}

$("#tagButtons").innerHTML = TAG_KEYS.map(
  (k, i) => `<button type="button" class="tagbtn t-${k}" data-tag="${k}" title="Alt+${i + 1}">${TAGS[k].icon} ${TAGS[k].label}</button>`
).join("");

function entryEl(e) {
  const el = document.createElement("div");
  el.className = "entry" + (e.tag ? ` tag-${e.tag}` : "");
  el.dataset.id = e.id;
  const who = e.speaker || (e.type === "note" ? "Note" : "");
  const badge = e.tag ? ` <span class="badge b-${e.tag}">${TAGS[e.tag].label}</span>` : "";
  el.innerHTML =
    `<span class="ts">${fmtTime(e.t)}</span>` +
    `<div class="eb"><div class="who">${esc(who)}${badge}</div><div class="txt">${esc(e.text)}</div></div>` +
    `<div class="ea">` +
    TAG_KEYS.map((k) => `<button type="button" data-tag="${k}" class="${e.tag === k ? "on" : ""}" title="${TAGS[k].label}">${TAGS[k].icon}</button>`).join("") +
    `<button type="button" data-del title="Delete">✕</button></div>`;
  return el;
}

function renderFeed() {
  const feed = $("#feed");
  feed.replaceChildren(...current.entries.map(entryEl));
  feed.scrollTop = feed.scrollHeight;
}

function addEntry(p) {
  if (!current) return;
  const e = makeEntry({ t: now(), ...p });
  if (!e.text) return;
  current.entries.push(e);
  const feed = $("#feed");
  const stick = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 80;
  feed.append(entryEl(e));
  if (stick) feed.scrollTop = feed.scrollHeight;
  $("#interim").textContent = "";
  updateCounts();
  scheduleSave();
  return e;
}

function toggleTag(id, tag) {
  const e = current.entries.find((x) => x.id === id);
  if (!e) return;
  e.tag = e.tag === tag ? null : tag;
  $(`#feed [data-id="${id}"]`)?.replaceWith(entryEl(e));
  updateCounts();
  scheduleSave();
}

function tagAction(tag) {
  const input = $("#noteInput");
  const text = input.value.trim();
  if (text) {
    addEntry({ text, type: "note", tag });
    input.value = "";
  } else {
    const last = current.entries.at(-1);
    if (!last) return toast("Nothing to tag yet. Type a note first.");
    toggleTag(last.id, tag);
  }
}

function updateCounts() {
  $("#counts").innerHTML = TAG_KEYS.map(
    (k) => `<div class="count c-${k}"><b>${current.entries.filter((e) => e.tag === k).length}</b><span>${TAGS[k].label}s</span></div>`
  ).join("");
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => store.saveMeeting(current).catch(() => {}), 2000);
}

function meterLoop() {
  $("#meter").style.width = (capture ? capture.level() * 100 : 0) + "%";
  rafId = requestAnimationFrame(meterLoop);
}

$("#feed").addEventListener("click", (ev) => {
  const btn = ev.target.closest("button");
  if (!btn) return;
  const el = btn.closest(".entry");
  if (btn.dataset.tag) toggleTag(el.dataset.id, btn.dataset.tag);
  else if ("del" in btn.dataset) {
    current.entries = current.entries.filter((e) => e.id !== el.dataset.id);
    el.remove();
    updateCounts();
    scheduleSave();
  }
});

$("#tagButtons").addEventListener("click", (e) => {
  const b = e.target.closest("[data-tag]");
  if (b) tagAction(b.dataset.tag);
});

$("#noteInput").addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  e.preventDefault();
  const text = e.target.value.trim();
  if (text) { addEntry({ text, type: "note" }); e.target.value = ""; }
});

$("#speaker").addEventListener("change", (e) => (speaker = e.target.value));
$("#agendaList").addEventListener("change", (e) => {
  if (e.target.dataset.i != null) current.agendaDone[+e.target.dataset.i] = e.target.checked;
});

window.addEventListener("keydown", (e) => {
  if (views.live.hidden || !e.altKey || !/^Digit[1-4]$/.test(e.code)) return;
  e.preventDefault();
  tagAction(TAG_KEYS[+e.code.slice(5) - 1]);
});

$("#importBtn").onclick = () => $("#importFile").click();
$("#importFile").onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  const items = parseTranscript(await file.text());
  if (!items.length) return toast("No transcript lines found in that file.");
  current.entries.push(...items);
  current.entries.sort((a, b) => a.t - b.t);
  renderFeed();
  updateCounts();
  scheduleSave();
  toast(`Imported ${items.length} lines.`);
};

$("#endBtn").onclick = async () => {
  if (!confirm("End this meeting and generate the minutes?")) return;
  $("#endBtn").disabled = true;
  transcriber?.stop();
  transcriber = null;
  clearInterval(tickId);
  cancelAnimationFrame(rafId);
  clearTimeout(saveTimer);

  current.duration = Math.round(now());
  current.audio = capture ? await capture.stop() : null;
  capture = null;
  current.status = "done";
  current.minutesMd = buildMinutes(current);

  try {
    await store.saveMeeting(current);
    if (current.audio) await store.saveAudio(current.id, current.audio);
  } catch {
    toast("Could not save to history (browser storage unavailable). Export your minutes now.");
  }
  $("#endBtn").disabled = false;
  openReview(current);
};

window.addEventListener("beforeunload", (e) => {
  if (!views.live.hidden) { e.preventDefault(); e.returnValue = ""; }
});

/* ====================== REVIEW ====================== */
const editor = $("#mdEditor");

function syncPreview() { $("#preview").innerHTML = exp.mdToHtml(editor.value); }

function persistMd() {
  current.minutesMd = editor.value;
  clearTimeout(editTimer);
  editTimer = setTimeout(() => store.saveMeeting(current).catch(() => {}), 1000);
}

function openReview(m) {
  current = m;
  show("review");
  $("#reviewTitle").textContent = m.title;
  $("#reviewMeta").textContent =
    `${new Date(m.startedAt).toLocaleString()} · ${durText(m.duration)} · ${m.entries.length} entries`;
  editor.value = m.minutesMd || buildMinutes(m);
  $("#inclTranscript").checked = editor.value.includes("## Full transcript");
  $("#audioBtn").disabled = !m.audio;
  syncPreview();
}

editor.addEventListener("input", () => { syncPreview(); persistMd(); });

$("#inclTranscript").onchange = (e) => {
  const base = editor.value.split(/\n## Full transcript[\s\S]*$/)[0].trimEnd();
  editor.value = e.target.checked ? `${base}\n\n${transcriptSection(current)}\n` : base + "\n";
  syncPreview();
  persistMd();
};

$("#regenBtn").onclick = () => {
  if (!confirm("Rebuild the minutes from your notes? Your manual edits will be replaced.")) return;
  editor.value = buildMinutes(current, { transcript: $("#inclTranscript").checked });
  syncPreview();
  persistMd();
};

$("#copyBtn").onclick = () =>
  navigator.clipboard.writeText(exp.emailText(editor.value))
    .then(() => toast("Email text copied to clipboard."))
    .catch(() => toast("Copy failed. Select the text in the editor instead."));

$("#mdBtn").onclick = () => exp.download(new Blob([editor.value], { type: "text/markdown" }), `${slug(current)}.md`);
$("#wordBtn").onclick = () => exp.exportWord($("#preview").innerHTML, current.title, `${slug(current)}.doc`);
$("#pdfBtn").onclick = () => {
  const old = document.title;
  document.title = slug(current);
  window.print();
  document.title = old;
};
$("#audioBtn").onclick = () => current.audio && exp.download(current.audio, `${slug(current)}.webm`);
$("#txtBtn").onclick = () => {
  const text = current.entries
    .map((e) => `[${fmtTime(e.t)}] ${e.speaker ? e.speaker + ": " : ""}${e.type === "note" ? "(note) " : ""}${e.text}`)
    .join("\n");
  exp.download(new Blob([text || "(empty)"], { type: "text/plain" }), `${slug(current)}-transcript.txt`);
};

/* ====================== HISTORY ====================== */
async function renderHistory() {
  const q = $("#search").value.trim().toLowerCase();
  const all = await store.listMeetings().catch(() => []);
  const list = all.filter((m) => !q || (m.title + " " + m.entries.map((e) => e.text).join(" ")).toLowerCase().includes(q));
  $("#historyList").innerHTML = list.length
    ? list.map((m) => `<li data-id="${m.id}">
        <button class="h-open" type="button"><b>${esc(m.title)}</b>
        <small>${new Date(m.startedAt).toLocaleDateString()} · ${durText(m.duration)} · ${m.entries.filter((e) => e.tag === "action").length} actions${m.status === "live" ? " · unfinished" : ""}</small></button>
        <button class="h-del" type="button" title="Delete">🗑</button></li>`).join("")
    : `<li class="muted">No meetings found.</li>`;
}

const closeDrawer = () => ($("#drawer").hidden = true);

$("#historyBtn").onclick = async () => { $("#drawer").hidden = false; await renderHistory(); };
$("#drawer").addEventListener("click", (e) => { if (e.target.closest("[data-close]")) closeDrawer(); });
$("#search").addEventListener("input", renderHistory);

$("#historyList").addEventListener("click", async (e) => {
  const li = e.target.closest("li[data-id]");
  if (!li) return;
  const id = li.dataset.id;
  if (e.target.closest(".h-del")) {
    if (confirm("Delete this meeting permanently?")) { await store.deleteMeeting(id); renderHistory(); }
    return;
  }
  if (!views.live.hidden) return toast("Finish the current meeting first.");
  const m = await store.getMeeting(id);
  if (!m) return;
  m.audio = m.hasAudio ? await store.getAudio(id) : null;
  closeDrawer();
  openReview(m);
});

$("#newBtn").onclick = () => {
  if (!views.live.hidden) return toast("End the current meeting first.");
  resetSetup();
  show("setup");
};
