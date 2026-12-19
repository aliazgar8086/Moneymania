// Live speech-to-text using the browser's Web Speech API (Chrome / Edge).
// NOTE: it listens to the default microphone, not to tab audio.

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

export class Transcriber {
  static get supported() { return !!SR; }

  constructor({ lang = "en-US", onFinal, onInterim, onError } = {}) {
    Object.assign(this, { lang, onFinal, onInterim, onError });
    this.running = false;
    this.rec = null;
  }

  start() {
    if (!SR) return;
    this.running = true;
    this.#spawn();
  }

  stop() {
    this.running = false;
    try { this.rec?.stop(); } catch { /* already stopped */ }
  }

  #spawn() {
    const r = new SR();
    r.continuous = true;
    r.interimResults = true;
    r.lang = this.lang;

    r.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        const text = res[0].transcript.trim();
        if (res.isFinal) { if (text) this.onFinal?.(text); }
        else interim += text + " ";
      }
      this.onInterim?.(interim.trim());
    };

    r.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      this.running = false;
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        this.onError?.("Microphone access is blocked, so the live transcript stopped.");
      } else if (e.error === "network") {
        this.onError?.("Speech service unreachable. Live transcript needs an internet connection.");
      } else {
        this.onError?.(`Speech recognition error: ${e.error}`);
      }
    };

    // The browser ends recognition after silence; restart while the meeting runs.
    r.onend = () => { if (this.running) setTimeout(() => this.running && this.#spawn(), 250); };

    this.rec = r;
    try { r.start(); } catch { /* already started */ }
  }
}
