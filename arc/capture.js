// Records meeting-tab audio + microphone into one mixed audio file.

export class MeetingCapture {
  #streams = [];

  constructor({ onTabEnded } = {}) {
    this.onTabEnded = onTabEnded;
    this.chunks = [];
  }

  /** Returns { tab, mic } telling which sources are actually active. */
  async start({ tab, mic }) {
    if (tab && !navigator.mediaDevices?.getDisplayMedia) {
      throw new Error("This browser cannot capture tab audio. Use Chrome or Edge.");
    }

    this.ctx = new AudioContext();
    this.ctx.resume?.();
    const dest = this.ctx.createMediaStreamDestination();
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    const mix = this.ctx.createGain();
    mix.connect(dest);
    mix.connect(this.analyser);

    const result = { tab: false, mic: false };

    try {
      if (tab) {
        // Chrome requires video:true to offer the "Share tab audio" option.
        const display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
        this.#streams.push(display);
        const video = display.getVideoTracks();
        video.forEach((t) => (t.enabled = false)); // unused, keep it cheap
        video[0]?.addEventListener("ended", () => this.onTabEnded?.());
        const audio = display.getAudioTracks();
        if (audio.length) {
          this.ctx.createMediaStreamSource(new MediaStream(audio)).connect(mix);
          result.tab = true;
        }
      }

      if (mic) {
        try {
          const s = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true },
          });
          this.#streams.push(s);
          this.ctx.createMediaStreamSource(s).connect(mix);
          result.mic = true;
        } catch { /* reported by the caller */ }
      }

      if (!result.tab && !result.mic) {
        throw new Error(
          tab
            ? "No audio was shared. In the picker choose a Chrome Tab and tick “Share tab audio”."
            : "Microphone access was denied."
        );
      }
    } catch (err) {
      this.#cleanup();
      throw err;
    }

    const type = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"]
      .find((t) => MediaRecorder.isTypeSupported(t));
    this.rec = new MediaRecorder(dest.stream, {
      ...(type && { mimeType: type }),
      audioBitsPerSecond: 64000,
    });
    this.rec.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
    this.rec.start(2000);
    return result;
  }

  /** Current input level, 0..1 (for the level meter). */
  level() {
    if (!this.analyser) return 0;
    const buf = (this.buf ??= new Uint8Array(this.analyser.fftSize));
    this.analyser.getByteTimeDomainData(buf);
    let sum = 0;
    for (const v of buf) { const x = (v - 128) / 128; sum += x * x; }
    return Math.min(1, Math.sqrt(sum / buf.length) * 3);
  }

  stop() {
    return new Promise((resolve) => {
      const rec = this.rec;
      if (!rec || rec.state === "inactive") { this.#cleanup(); return resolve(null); }
      rec.onstop = () => {
        const blob = new Blob(this.chunks, { type: rec.mimeType || "audio/webm" });
        this.#cleanup();
        resolve(blob);
      };
      rec.stop();
    });
  }

  #cleanup() {
    this.#streams.forEach((s) => s.getTracks().forEach((t) => t.stop()));
    this.#streams = [];
    this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.analyser = null;
  }
}
