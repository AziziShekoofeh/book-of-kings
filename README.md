# فردوسی‌خوانی — همراهِ صوتی و زیرنویس فارسی شاهنامه
# Ferdowsi Captions (Phone-First Open-Source PWA)

An open-source, mobile-first Progressive Web App (PWA) for listening to Dr. Amir Khadem's **[Reading Ferdowsi (فردوسی‌خوانی)](https://feeds.acast.com/public/shows/reading-ferdowsi)** podcast with **synchronized Persian Shahnameh verses**, plain-Persian verse meanings, and Dr. Khadem's spoken explanations right in front of you—no physical copy of the Shahnameh needed.

## Features

- **Built-in Podcast Audio Player**: Streams directly from the official public *Reading Ferdowsi* Acast RSS feed (no manual syncing with Spotify required), with automatic pre-roll duration compensation.
- **Phone-First PWA**: Installable directly to your iPhone or Android Home Screen via Safari / Chrome, with lock-screen & headphone controls (`MediaSession` API).
- **Remembers Where You Left Off**: Saves your playback timestamp per episode, speed, theme, font size, and bookmarked Shahnameh couplets locally (`localStorage`).
- **Two Reading Modes**:
  - **همراه (Follow-Along)**: Full chronological Shahnameh couplets + Amir Khadem's commentary, with tap-any-verse to seek and a floating *"بازگشت به صدای فعلی"* button if you scroll away.
  - **زیرنویس (Focused Caption Mode)**: Large, distraction-free live lyrics view for hands-free listening.
- **Plain-Persian Meanings (`معنی`)**: Toggle concise Persian paraphrases under any Shahnameh couplet.
- **Reusable Episode Pipeline**: Generate aligned JSON & `.srt` files for Episodes 2–179 with one command.

---

## Install on Your Phone (Free via GitHub Pages)

1. Push this repository to GitHub.
2. In your repository **Settings → Pages**, set **Source** to **GitHub Actions**.
3. The included workflow (`.github/workflows/deploy.yml`) publishes your live URL at `https://<your-username>.github.io/<repo-name>/`.
4. Open the URL on your phone:
   - **iPhone (Safari)**: Tap **Share → Add to Home Screen**.
   - **Android (Chrome)**: Tap **Menu (⋮) → Install app / Add to Home screen**.

---

## Run Locally

Zero build step required—just serve the repository root:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000`.

---

## Adding Episode 2, 3, … (Reusable Pipeline)

Install the Python pipeline dependencies once:

```bash
pip install -r pipeline/requirements.txt
```

Generate captions & aligned Shahnameh couplets for any episode (for example, Episode 2 — *داستان هوشنگ و طهمورت و جمشید*):

```bash
python pipeline/process_episode.py \
  --episode 2 \
  --ganjoor hooshang tahmoores jamshid
```

This automatically:
1. Fetches the episode metadata & official MP3 stream URL from the *Reading Ferdowsi* RSS feed.
2. Transcribes the Persian audio using **[Taraneh-WBase](https://huggingface.co/areffarhadi/Taraneh-WBase)** (`faster-whisper` CTranslate2 int8, multi-worker VAD).
3. Fetches canonical Shahnameh verses & Persian summaries from the public **[Ganjoor API](https://api.ganjoor.net)**.
4. Aligns spoken recitation to canonical couplets via weighted Longest Increasing Subsequence.
5. Writes `episodes/ep002.json`, `subtitles/ep002.srt`, and adds Episode 2 to `episodes/index.json`.

Commit and push—your phone PWA updates automatically!

---

## Credits & Licensing

- **Code**: MIT License (see `LICENSE`).
- **Podcast Audio**: Streamed directly from the official public RSS feed of *Reading Ferdowsi (فردوسی‌خوانی)* by **Dr. Amir Khadem** (no audio files are re-hosted in this repository).
- **Shahnameh Text & Paraphrases**: Public domain poetry by Hakim Abolqasem Ferdowsi, aligned via [Ganjoor](https://ganjoor.net) and adapted to Dr. Jalal Khaleghi-Motlagh's critical edition where recited.
- **Persian ASR**: [Taraneh-WBase](https://huggingface.co/areffarhadi/Taraneh-WBase) by Aref Farhadipour (MIT License).
