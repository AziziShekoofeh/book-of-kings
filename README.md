# فردوسی‌خوانی — Book of Kings
# Synced Persian Shahnameh Companion PWA

An unofficial, open-source, mobile-first Progressive Web App (PWA) for listening to Dr. Amir Khadem's **[Reading Ferdowsi (فردوسی‌خوانی)](https://shows.acast.com/reading-ferdowsi)** podcast with **synchronized Persian Shahnameh verses**, plain-Persian verse meanings, and Dr. Khadem's spoken explanations right in front of you — no physical copy of the Shahnameh needed.

> **Live App:** https://azizishekoofeh.github.io/book-of-kings/  
> **Included:** Episodes **1–20** (**4,916** Shahnameh couplets, **~20 hours** of synced Persian audio).

## Features

- **Zero Audio Re-Hosting**: Streams directly from the official public *Reading Ferdowsi* Acast RSS feed (`https://feeds.acast.com/public/shows/reading-ferdowsi`) — every play goes to the creator's official feed, with automatic pre-roll duration compensation and `±1s` / `±10s` fine sync controls.
- **Installable Phone App (PWA / WebAPK)**: Install directly to your Android or iPhone Home Screen via Chrome or Safari, with full-screen mode, background playback, and lock-screen / Bluetooth controls (`MediaSession` API).
- **Remembers Where You Left Off**: Saves playback position per episode, speed, theme, font size, screen behavior, and bookmarked Shahnameh couplets locally (`localStorage`).
- **4-Mode Screen Control**: Keep screen awake while listening, awake only during Shahnameh verses, Study Mode (auto-pause on screen lock), or normal background playback.
- **Two Reading Modes**:
  - **همراه (Follow-Along)**: Full chronological Shahnameh couplets + commentary, tap any verse to seek, plus a floating *"بازگشت به صدای فعلی"* button.
  - **زیرنویس (Focused Caption Mode)**: Large, distraction-free live lyrics view.
- **Plain-Persian Meanings (`معنی`)**: Toggle concise Persian paraphrases under any Shahnameh couplet.
- **Reusable Episode Pipeline**: Extract aligned JSON & `.srt` files for additional episodes automatically.

---

## Install on Your Phone

Open **https://azizishekoofeh.github.io/book-of-kings/** on your phone:
- **Android (Chrome)**: Tap **Menu (`⋮`) → Install app** (or **Add to Home screen**).
- **iPhone (Safari)**: Tap **Share → Add to Home Screen**.

---

## Run Locally

Zero build step required — run the included HTTP/1.1 Range server:

```bash
python3 server.py --port 8765
```

Then open `http://localhost:8765`.

---

## Adding More Episodes (Reusable Pipeline)

Install the Python pipeline dependencies once:

```bash
pip install -r pipeline/requirements.txt
```

Generate captions & aligned Shahnameh couplets for any episode:

```bash
python pipeline/process_episode.py \
  --episode 2 \
  --ganjoor hushang tahmoores jamshid
```

Or run the batch extractor (`pipeline/batch_episodes.py`). Commit and push — GitHub Actions (`.github/workflows/deploy.yml`) automatically updates the live phone app!

---

## Credits, Audio Ownership & Support

- **Podcast & Audio Owner**: All podcast audio and spoken commentary belong to **Dr. Amir Khadem** ([Reading Ferdowsi / فردوسی‌خوانی](https://shows.acast.com/reading-ferdowsi)). This project is an unofficial, free, non-commercial companion app and hosts **zero** audio files. Support Dr. Amir Khadem directly at **[سایت ماجرای ایران (majera.xyz)](https://majera.xyz/)** and on **[Instagram (@majerayeiran)](https://www.instagram.com/majerayeiran/)**.
- **Shahnameh Text & Paraphrases**: Public domain poetry by Hakim Abolqasem Ferdowsi, following **Dr. Jalal Khaleghi-Motlagh's critical edition** (*انتشارات سخن*) as recited in the podcast, with verse lookup & plain-Persian summaries assisted by **[Ganjoor](https://ganjoor.net/ferdousi/shahname)**.
- **Persian ASR**: [Taraneh-WBase](https://huggingface.co/areffarhadi/Taraneh-WBase) by Aref Farhadipour (MIT License).
- **App & Pipeline Code**: MIT License (see [LICENSE](LICENSE)).
