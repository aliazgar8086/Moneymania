# ✎ MeetingScribe

**Take Minutes of Meeting (MoM) for any online meeting, right in your browser.**
Record audio, take tagged notes, and export polished minutes. No account, no backend, no build step.

<!-- Add a screenshot or GIF: ![MeetingScribe](docs/screenshot.png) -->

## ✨ Features

- 🎙️ Record **meeting tab audio** (Meet, Zoom web, Teams web) plus your **microphone** into one file
- 📝 **Live transcript** with timestamps (browser speech recognition) and manual notes
- 🏷️ One-click tags: **Decision · Action · Question · Important** (shortcuts `Alt+1…4`)
- 👥 Attendees, speaker labels and an agenda checklist
- 📥 **Import transcripts** (`.txt`, `.vtt`, `.srt`) from Meet, Zoom or Teams
- 🤖 Rule-based **action-item detection** (owner and due date: "Sara will send the report by Friday")
- 📄 Standard MoM template, **editable** with live preview
- 📤 Export: **Markdown, Word, PDF**, plain-text transcript, audio, or copy as an **email**
- 🗂️ Meeting **history with search** (saved locally in IndexedDB)
- 🪶 Zero dependencies, vanilla JavaScript (ES modules)

## 🚀 Quick start

```bash
git clone https://github.com/aliazgar8086/Moneymania.git
cd Moneymania
npm start
```

Open **http://localhost:5173** in **Chrome or Edge**.

No Node? Any static server works:

```bash
python3 -m http.server 5173
```

> Capturing audio needs a secure context: use `localhost` or HTTPS (GitHub Pages works).

## 🧭 How to use

1. Fill in the title, attendees and agenda.
2. Click **Start meeting**. In the share dialog choose a **Chrome Tab** and tick **“Share tab audio”**.
3. Type notes (Enter) and tag them. Empty box plus a tag button tags the latest line.
4. Click **End meeting** to generate the minutes.
5. Edit the Markdown on the left; the formatted preview updates on the right.
6. Export or **Copy as email**. For PDF, choose *Save as PDF* in the print dialog.

## ⚠️ Honest limitations

- **The live transcript listens to your microphone only.** Browsers don't let speech recognition read tab audio. Other participants are transcribed only if their voices come through your speakers. Otherwise use manual notes, import the platform's transcript file, or download the recorded audio.
- In Chrome, speech recognition is performed by a cloud service. If you need everything fully local, untick **Live transcript**; audio recording, notes and exports never leave your device.
- Tab audio capture works in Chromium browsers (Chrome, Edge). Firefox and Safari can't capture tab audio.
- "Word" export saves an HTML-based `.doc` file that opens in Word, Pages and LibreOffice.
- Action-item detection is keyword-based. Always review the suggested items.

## 🏗️ Project structure

| File | Purpose |
| --- | --- |
| `src/main.js` | UI wiring, live meeting flow, review and history |
| `src/capture.js` | Tab + microphone audio mixing and recording |
| `src/transcriber.js` | Live speech-to-text (Web Speech API) |
| `src/notes.js` | Entries, tags, transcript-file parser |
| `src/minutes.js` | MoM builder and action-item extraction |
| `src/storage.js` | IndexedDB meeting history |
| `src/export.js` | Markdown renderer, Word / email export |

## 🗺️ Roadmap

- [ ] Offline Whisper transcription (transformers.js) for tab audio, any browser
- [ ] True `.docx` export
- [ ] AI summaries using the user's own API key
- [ ] Calendar (`.ics`) import for attendees and agenda
- [ ] Meeting templates (stand-up, retro, 1:1)
- [ ] Import/export meeting history as JSON

## 🤝 Contributing

Contributions are welcome! Fork the repo, create a branch, and open a pull request. Please keep the project dependency-free where possible.

## 📄 License

[MIT](LICENSE)
