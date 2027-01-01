#!/usr/bin/env python3
"""
Batch extractor for Episodes 2 through 11 of Reading Ferdowsi (فردوسی‌خوانی).
Runs incrementally: each episode is immediately written to episodes/epNNN.json,
subtitles/epNNN.srt, .cache/epNNN.mp3 (trimmed cleanly past any Acast pre-roll),
and added to episodes/index.json as soon as it finishes.
"""

from __future__ import annotations

import json
import multiprocessing as mp
import os
import re
import subprocess
import time
import urllib.request
import xml.etree.ElementTree as ET
from difflib import SequenceMatcher
from pathlib import Path

import av
import numpy as np
from faster_whisper import WhisperModel
from faster_whisper.vad import VadOptions, get_speech_timestamps

REPO = Path("/home/antigravity/ferdowsi-captions")
CACHE = REPO / ".cache"
CT2_DIR = CACHE / "taraneh-wbase-ct2"
RSS_URL = "https://feeds.acast.com/public/shows/reading-ferdowsi"
SR = 16000

# (episode_number, rss_1based_index, ganjoor_slugs)
# All 179 main numbered Shahnameh episodes (skipping the 17 special/announcement RSS items)
BATCH_PLAN = [
    (2, 2, ["hushang", "tahmoores", "jamshid"]),
    (3, 3, ["zahak"]),
    (4, 4, ["zahak"]),
    (5, 5, ["fereydoon"]),
    (6, 6, ["fereydoon"]),
    (7, 7, ["fereydoon"]),
    (8, 8, ["manoochehr"]),
    (9, 9, ["manoochehr"]),
    (10, 11, ["manoochehr"]),
    (11, 12, ["manoochehr"]),
    (12, 13, ["manoochehr"]),
    (13, 14, ["nozar"]),
    (14, 15, ["nozar", "zutahmasb", "garshasp"]),
    (15, 16, ["garshasp", "kqobad"]),
    (16, 17, ["kqobad"]),
    (17, 18, ["kkavoos"]),
    (18, 19, ["kkavoos"]),
    (19, 20, ["kkavoos"]),
    (20, 21, ["hamavaran"]),
    # Ep 21–179 (original unabridged 2018–2021 recordings)
    (21, 23, ["hamavaran"]),
    (22, 24, ["hamavaran", "sohrab"]),
    (23, 25, ["sohrab"]),
    (24, 26, ["sohrab"]),
    (25, 27, ["sohrab"]),
    (26, 28, ["siavosh"]),
    (27, 29, ["siavosh"]),
    (28, 30, ["siavosh"]),
    (29, 31, ["siavosh"]),
    (30, 32, ["siavosh"]),
    (31, 33, ["siavosh"]),
    (32, 34, ["siavosh"]),
    (33, 35, ["siavosh"]),
    (34, 36, ["siavosh"]),
    (35, 38, ["siavosh"]),
    (36, 39, ["siavosh"]),
    (37, 40, ["siavosh", "kkhosro"]),
    (38, 41, ["siavosh", "kkhosro"]),
    (39, 42, ["kkhosro"]),
    (40, 43, ["kkhosro"]),
    (41, 45, ["kkhosro", "forood"]),
    (42, 46, ["forood"]),
    (43, 47, ["forood"]),
    (44, 48, ["forood"]),
    (45, 49, ["forood", "kamoos"]),
    (46, 50, ["kamoos"]),
    (47, 51, ["kamoos"]),
    (48, 52, ["kamoos"]),
    (49, 53, ["kamoos"]),
    (50, 54, ["kamoos"]),
    (51, 55, ["kamoos", "khaghan"]),
    (52, 56, ["kamoos", "khaghan"]),
    (53, 57, ["khaghan"]),
    (54, 58, ["khaghan"]),
    (55, 59, ["khaghan"]),
    (56, 60, ["akvan"]),
    (57, 61, ["bizhan"]),
    (58, 62, ["bizhan"]),
    (59, 63, ["bizhan"]),
    (60, 64, ["bizhan"]),
    (61, 67, ["bizhan"]),
    (62, 69, ["12rokh"]),
    (63, 70, ["12rokh"]),
    (64, 71, ["12rokh"]),
    (65, 72, ["12rokh"]),
    (66, 73, ["12rokh"]),
    (67, 74, ["12rokh"]),
    (68, 75, ["12rokh"]),
    (69, 76, ["12rokh"]),
    (70, 77, ["mahmood"]),
    (71, 78, ["mahmood"]),
    (72, 79, ["mahmood"]),
    (73, 80, ["mahmood"]),
    (74, 81, ["mahmood"]),
    (75, 82, ["mahmood"]),
    (76, 83, ["mahmood"]),
    (77, 84, ["mahmood"]),
    (78, 85, ["mahmood"]),
    (79, 86, ["mahmood"]),
    (80, 87, ["mahmood"]),
    (81, 89, ["lohrasp"]),
    (82, 90, ["lohrasp"]),
    (83, 91, ["lohrasp"]),
    (84, 92, ["lohrasp", "goshtasp"]),
    (85, 93, ["goshtasp"]),
    (86, 94, ["goshtasp"]),
    (87, 95, ["goshtasp"]),
    (88, 96, ["goshtasp"]),
    (89, 97, ["goshtasp"]),
    (90, 98, ["goshtasp"]),
    (91, 99, ["goshtasp", "7esfandyar"]),
    (92, 100, ["7esfandyar"]),
    (93, 101, ["7esfandyar"]),
    (94, 102, ["7esfandyar"]),
    (95, 103, ["esfandyar"]),
    (96, 104, ["esfandyar"]),
    (97, 105, ["esfandyar"]),
    (98, 106, ["esfandyar"]),
    (99, 107, ["esfandyar"]),
    (100, 108, ["esfandyar"]),
    (101, 109, ["esfandyar"]),
    (102, 110, ["esfandyar"]),
    (103, 113, ["shqad"]),
    (104, 114, ["bahman"]),
    (105, 115, ["homa", "darab"]),
    (106, 116, ["darab"]),
    (107, 117, ["dara"]),
    (108, 118, ["dara", "eskandar"]),
    (109, 119, ["eskandar"]),
    (110, 120, ["eskandar"]),
    (111, 121, ["eskandar"]),
    (112, 122, ["eskandar"]),
    (113, 123, ["eskandar"]),
    (114, 124, ["eskandar"]),
    (115, 125, ["eskandar"]),
    (116, 126, ["ashkanian"]),
    (117, 127, ["ashkanian", "ardeshir"]),
    (118, 128, ["ardeshir"]),
    (119, 129, ["ardeshir"]),
    (120, 130, ["ardeshir"]),
    (121, 132, ["shapoor"]),
    (122, 133, ["oormazd", "bahram", "bahram19", "bahramian", "nrsi", "oorner"]),
    (123, 134, ["zolaktaf"]),
    (124, 135, ["zolaktaf"]),
    (125, 136, ["zolaktaf", "nekookar", "shapoor3", "bahpoor", "bezehgar"]),
    (126, 137, ["bezehgar", "bahgoor"]),
    (127, 138, ["bezehgar", "bahgoor"]),
    (128, 139, ["bahgoor"]),
    (129, 140, ["bahgoor"]),
    (130, 141, ["bahgoor"]),
    (131, 142, ["bahgoor"]),
    (132, 143, ["bahgoor"]),
    (133, 144, ["bahgoor"]),
    (134, 145, ["bahgoor"]),
    (135, 146, ["bahgoor"]),
    (136, 147, ["bahgoor"]),
    (137, 148, ["bahgoor"]),
    (138, 149, ["yazdgerd", "qobad"]),
    (139, 150, ["qobad"]),
    (140, 151, ["qobad", "anooshirvan"]),
    (141, 152, ["anooshirvan"]),
    (142, 153, ["anooshirvan"]),
    (143, 154, ["anooshirvan"]),
    (144, 155, ["anooshirvan"]),
    (145, 156, ["anooshirvan"]),
    (146, 157, ["anooshirvan"]),
    (147, 158, ["anooshirvan"]),
    (148, 159, ["anooshirvan"]),
    (149, 160, ["anooshirvan"]),
    (150, 161, ["anooshirvan"]),
    (151, 162, ["anooshirvan"]),
    (152, 163, ["anooshirvan"]),
    (153, 164, ["anooshirvan", "hormozd"]),
    (154, 166, ["hormozd"]),
    (155, 167, ["hormozd"]),
    (156, 168, ["hormozd"]),
    (157, 169, ["hormozd"]),
    (158, 170, ["hormozd"]),
    (159, 171, ["hormozd"]),
    (160, 172, ["hormozd"]),
    (161, 176, ["hormozd", "parviz"]),
    (162, 177, ["parviz"]),
    (163, 178, ["parviz"]),
    (164, 179, ["parviz"]),
    (165, 180, ["parviz"]),
    (166, 181, ["parviz"]),
    (167, 182, ["parviz"]),
    (168, 183, ["parviz"]),
    (169, 184, ["parviz"]),
    (170, 185, ["parviz"]),
    (171, 186, ["parviz"]),
    (172, 187, ["parviz"]),
    (173, 188, ["parviz"]),
    (174, 189, ["parviz"]),
    (175, 190, ["parviz"]),
    (176, 191, ["shirooye", "ardeshiroo", "farayeen", "pooran", "azarmdokht", "farrokh"]),
    (177, 192, ["yazdgerd3"]),
    (178, 193, ["yazdgerd3"]),
    (179, 194, ["yazdgerd3"]),
]

DIAC = re.compile(r"[\u064B-\u065F\u0670\u0640\u200c\u200d]")
NON_FA = re.compile(r"[^آاآبپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی]")
PERSIAN_DIGITS = str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹")

CLEAN_RULES = [
    (r"فردوسی\s+خانی", "فردوسی‌خوانی"),
    (r"شاهنامه\s+خانی", "شاهنامه‌خوانی"),
    (r"گریه\s*و\s*مرد|گریومرد|گریومرز|گیومرد|گیو\s+مرد", "گیومرت"),
    (r"هوشند\b", "هوشنگ"),
    (r"خدا\s+نگه\s+دار", "خدانگهدار"),
    (r"\b(\S+)\s+های\b", r"\1‌های"),
    (r"\b(\S+)\s+هاست\b", r"\1‌هاست"),
    (r"\b(\S+)\s+ها\b", r"\1‌ها"),
    (
        r"\bمی\s*(کنم|کنی|کنه|کنیم|کنید|کنن|کنند|شه|شد|شده|شود|شوند|تونم|تونی|تونه|تونیم|تونید|تونن|تونند|خوام|خواد|گم|گه|گیم|گوید|خونم|خونه|بینم|بینه|بینیم|دونم|دونه|رسه|رسد|ذارم|ذاره|بره|برن|یاره|آید)\b",
        r"می‌\1",
    ),
    (
        r"\bنمی\s*(کنم|کنی|کنه|کنیم|کنید|کنن|شه|شد|شده|تونم|تونه|خوام|خواد|گم|گه|خونم|دونم|رسه)\b",
        r"نمی‌\1",
    ),
]


def norm(s: str) -> str:
    s = DIAC.sub("", s)
    s = (
        s.replace("ي", "ی")
        .replace("ك", "ک")
        .replace("أ", "ا")
        .replace("إ", "ا")
        .replace("آ", "ا")
        .replace("ة", "ه")
        .replace("ؤ", "و")
        .replace("ئ", "ی")
        .replace("ء", "")
    )
    return NON_FA.sub("", s)


def trigrams(s: str) -> set[str]:
    return {s[i : i + 3] for i in range(max(0, len(s) - 2))}


def clean_commentary(text: str) -> str:
    t = text.strip()
    for pat, rep in CLEAN_RULES:
        t = re.sub(pat, rep, t)
    t = t.translate(PERSIAN_DIGITS)
    return re.sub(r"\s{2,}", " ", t)


def clean_hemistich(s: str) -> str:
    s = s.replace("\u00a0", " ")
    s = re.sub(r"[،,]\s*[،,]+", "،", s)
    s = re.sub(r"\s+،", "،", s)
    return re.sub(r"\s{2,}", " ", s).strip()


def fmt_srt(sec: float) -> str:
    sec = max(0.0, sec)
    ms = int(round((sec - int(sec)) * 1000))
    total = int(sec)
    if ms >= 1000:
        ms -= 1000
        total += 1
    h, m, s = total // 3600, (total % 3600) // 60, total % 60
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def parse_itunes_duration(val: str | None) -> float:
    if not val:
        return 0.0
    parts = [int(p) for p in val.strip().split(":") if p.isdigit()]
    if len(parts) == 3:
        return parts[0] * 3600 + parts[1] * 60 + parts[2]
    if len(parts) == 2:
        return parts[0] * 60 + parts[1]
    return float(parts[0]) if parts else 0.0


def http_get_bytes(url: str, timeout: int = 35, retries: int = 5) -> bytes:
    last_err = None
    for attempt in range(retries):
        try:
            res = subprocess.run(
                [
                    "curl", "-4", "-fsSL",
                    "--connect-timeout", "15",
                    "--max-time", str(timeout),
                    "-A", "Mozilla/5.0",
                    url,
                ],
                capture_output=True,
                check=True,
            )
            return res.stdout
        except Exception as exc:
            last_err = exc
            time.sleep(min(2.0 * (attempt + 1), 8.0))
    raise RuntimeError(f"HTTP GET failed after {retries} attempts for {url}: {last_err}")


def http_get_json(url: str, timeout: int = 35, retries: int = 5):
    return json.loads(http_get_bytes(url, timeout=timeout, retries=retries).decode("utf-8"))


def download_file(url: str, dest: Path, timeout: int = 240, retries: int = 5) -> None:
    part = dest.with_suffix(dest.suffix + ".part")
    last_err = None
    for attempt in range(retries):
        try:
            subprocess.run(
                [
                    "curl", "-4", "-fsSL",
                    "--connect-timeout", "20",
                    "--max-time", str(timeout),
                    "-A", "Mozilla/5.0",
                    "-o", str(part),
                    url,
                ],
                check=True,
            )
            part.replace(dest)
            return
        except Exception as exc:
            last_err = exc
            if part.exists():
                part.unlink(missing_ok=True)
            time.sleep(min(3.0 * (attempt + 1), 10.0))
    raise RuntimeError(f"Download failed after {retries} attempts for {url}: {last_err}")


def fetch_rss_all() -> list[dict]:
    root = ET.fromstring(http_get_bytes(RSS_URL, timeout=40))
    items = list(reversed(root.findall(".//item")))
    out = []
    for i, it in enumerate(items, 1):
        enc = it.find("enclosure")
        out.append({
            "rss_idx": i,
            "title": (it.findtext("title") or f"قسمت {i}").strip(),
            "pubDate": (it.findtext("pubDate") or "").strip(),
            "audioUrl": enc.attrib["url"] if enc is not None else "",
            "itunesDuration": parse_itunes_duration(
                it.findtext("{http://www.itunes.com/dtds/podcast-1.0.dtd}duration")
            ),
        })
    return out


def fetch_ganjoor_cached(slug: str) -> list[dict]:
    cache_file = CACHE / f"ganjoor_{slug}.json"
    if cache_file.exists():
        return json.loads(cache_file.read_text(encoding="utf-8"))

    print(f"  [Ganjoor] Fetching category '{slug}'...", flush=True)
    u = f"https://api.ganjoor.net/api/ganjoor/page?url=/ferdousi/shahname/{slug}"
    d = http_get_json(u)
    cat_id = d["poetOrCat"]["cat"]["id"]
    u2 = f"https://api.ganjoor.net/api/ganjoor/cat/{cat_id}?poems=true"
    d2 = http_get_json(u2)
    sections = []
    for p in d2["cat"]["poems"]:
        pid = p["id"]
        pu = f"https://api.ganjoor.net/api/ganjoor/poem/{pid}?catInfo=false&catPoems=false&rhymes=false&recitations=false&images=false&songs=false&comments=false&navigation=false"
        pd = http_get_json(pu)
        verses = pd.get("verses") or []
        couplets = []
        for i in range(0, len(verses), 2):
            m1 = clean_hemistich(verses[i]["text"])
            m2 = clean_hemistich(verses[i + 1]["text"] if i + 1 < len(verses) else "")
            summary = (verses[i].get("coupletSummary") or "").strip()
            couplets.append({"m1": m1, "m2": m2, "summary": summary})
        sections.append({"id": pid, "slug": slug, "title": pd["title"], "couplets": couplets})
        time.sleep(0.15)

    cache_file.write_text(json.dumps(sections, ensure_ascii=False), encoding="utf-8")
    print(f"  [Ganjoor] Cached '{slug}': {len(sections)} sections, {sum(len(s['couplets']) for s in sections)} couplets", flush=True)
    return sections


def decode_mp3_to_npy(mp3_path: Path, npy_path: Path) -> float:
    container = av.open(str(mp3_path))
    resampler = av.audio.resampler.AudioResampler(format="fltp", layout="mono", rate=SR)
    chunks = []
    for packet in container.demux(audio=0):
        try:
            for frame in packet.decode():
                for f2 in resampler.resample(frame):
                    chunks.append(f2.to_ndarray()[0])
        except Exception:
            continue
    container.close()
    audio = np.concatenate(chunks)
    np.save(str(npy_path), audio)
    return len(audio) / float(SR)


def trim_mp3(src: Path, dst: Path, cut_sec: float, end_sec: float | None = None) -> None:
    inp = av.open(str(src))
    in_stream = inp.streams.audio[0]
    with open(dst, "wb") as f:
        for pkt in inp.demux(in_stream):
            if pkt.pts is None or pkt.time_base is None:
                continue
            t = float(pkt.pts * pkt.time_base)
            if t < cut_sec:
                continue
            if end_sec is not None and t > end_sec:
                break
            raw = bytes(pkt)
            if raw:
                f.write(raw)
    inp.close()


def _transcribe_worker(args):
    idx, start_sec, end_sec, npy_path = args
    try:
        os.nice(10)
    except Exception:
        pass
    audio = np.load(npy_path, mmap_mode="r")
    clip = np.array(audio[int(start_sec * SR) : int(end_sec * SR)], dtype=np.float32)
    opts = VadOptions(
        threshold=0.45,
        min_speech_duration_ms=250,
        max_speech_duration_s=11.0,
        min_silence_duration_ms=300,
        speech_pad_ms=150,
    )
    ts = get_speech_timestamps(clip, opts)
    merged = []
    for t in ts:
        if merged and (t["end"] - merged[-1]["start"]) <= 10.5 * SR and (t["start"] - merged[-1]["end"]) <= 1.2 * SR:
            merged[-1]["end"] = t["end"]
        else:
            merged.append({"start": t["start"], "end": t["end"]})

    model = WhisperModel(str(CT2_DIR), device="cpu", compute_type="int8", cpu_threads=1)
    out = []
    for seg_t in merged:
        sub = clip[seg_t["start"] : seg_t["end"]]
        segs, _ = model.transcribe(
            sub,
            language="fa",
            beam_size=1,
            vad_filter=False,
            without_timestamps=True,
            condition_on_previous_text=False,
        )
        txt = " ".join(s.text.strip() for s in segs).strip()
        if txt:
            out.append({
                "start": round(start_sec + seg_t["start"] / SR, 2),
                "end": round(start_sec + seg_t["end"] / SR, 2),
                "text": txt,
            })
    return out


def transcribe_parallel(npy_path: Path, total_sec: float, workers: int = 3) -> list[dict]:
    chunk = total_sec / workers
    tasks = [(i, i * chunk, min(total_sec, (i + 1) * chunk), str(npy_path)) for i in range(workers)]
    with mp.Pool(workers) as pool:
        results = pool.map(_transcribe_worker, tasks)
    all_segs = [seg for r in results for seg in r]
    all_segs.sort(key=lambda x: x["start"])
    return all_segs


def best_word_window_match(needle_norm: str, seg_text: str) -> tuple[float, int, int]:
    words = [(m.group(0), m.start(), m.end()) for m in re.finditer(r"\S+", seg_text)]
    if not words or not needle_norm:
        return 0.0, 0, 0
    wnorms = [norm(w[0]) for w in words]
    ntris = trigrams(needle_norm)
    nlen = len(needle_norm)
    best_score, best_span = 0.0, (0, 0)
    for i in range(len(words)):
        acc = ""
        for j in range(i, min(len(words), i + 14)):
            acc += wnorms[j]
            alen = len(acc)
            if alen < nlen * 0.55:
                continue
            if alen > nlen * 1.45:
                break
            atris = trigrams(acc)
            if ntris and (len(ntris & atris) / len(ntris)) < 0.25:
                continue
            r = SequenceMatcher(None, needle_norm, acc).ratio()
            if r > best_score:
                best_score = r
                best_span = (words[i][1], words[j][2])
    return best_score, best_span[0], best_span[1]


def detect_preroll_end(segs: list[dict], itunes_dur: float, total_dur: float) -> int:
    approx_offset = max(0.0, total_dur - itunes_dur) if itunes_dur > 60 else 0.0
    if approx_offset < 15.0:
        return 0
    max_search = min(total_dur * 0.25, max(520.0, approx_offset + 120.0))
    promo_end_idx = 0
    for i, s in enumerate(segs):
        if s["start"] > max_search:
            break
        if "دعوت" in s["text"] and "گوش کنید" in s["text"]:
            promo_end_idx = i + 1
            break

    # Primary: Amir Khadem's episode title announcement ("فردوسی‌خوانی، قسمت ...")
    for i in range(max(1, promo_end_idx), len(segs)):
        s = segs[i]
        if s["start"] > max_search:
            break
        txt = s["text"]
        if any(bad in txt for bad in ("ماجرای ایران", "سازنده پادکست", "سایت ماجرا")):
            continue
        if (
            ("فردوسی" in txt and any(k in txt for k in ("قسمت", "داستان", "ضبط", "خوانی", "خانی")))
            or ("قسمت" in txt and any(k in txt for k in ("داستان", "پادشاه", "شاهنامه")))
            or ("امیر خادم" in txt and any(k in txt for k in ("سلام", "قسمت", "فردوسی", "شاهنامه")))
        ):
            return i

    # Fallback: first Persian-looking segment after approx_offset - 60 (or promo_end_idx)
    if promo_end_idx > 0:
        return min(promo_end_idx, len(segs) - 1)
    for i, s in enumerate(segs):
        if s["start"] >= approx_offset - 5:
            return i
    return 0


def detect_postroll_end(segs: list[dict], ep_start_sec: float, itunes_dur: float, total_dur: float) -> tuple[int, float]:
    """Return (ep_end_idx_exclusive, ep_end_sec) stripping any trailing Acast post-roll ads."""
    if not segs:
        return 0, total_dur
    signoff_idx = -1
    for i in range(len(segs) - 1, -1, -1):
        s = segs[i]
        if total_dur - s["start"] > 180.0:
            break
        txt = s["text"]
        if any(
            k in txt
            for k in (
                "خدانگهدار", "خدا نگه", "نگهدار", "نگه دار", "خداحافظ", "بدرود",
                "هفته آینده", "هفته ی آینده", "قسمت آینده", "قسمت بعدی", "قسمت بعد",
                "فعلا", "فعلاً",
            )
        ):
            signoff_idx = i
            break
    if signoff_idx >= 0 and signoff_idx < len(segs) - 1:
        signoff_end = segs[signoff_idx]["end"]
        next_start = segs[signoff_idx + 1]["start"]
        # If there is a noticeable pause/music gap (>= 12s) followed by trailing speech (post-roll ad)
        if (next_start - signoff_end) >= 12.0 or (total_dur - ep_start_sec) > (itunes_dur + 35.0):
            return signoff_idx + 1, min(total_dur, signoff_end + 8.0)
    return len(segs), total_dur


def align_episode(
    segs: list[dict], sections: list[dict], ep_start_idx: int, ep_end_idx: int | None = None
) -> tuple[list[dict], list[dict], list[str]]:
    segs = segs[: ep_end_idx if ep_end_idx is not None else len(segs)]
    couplets = []
    for si, sec in enumerate(sections):
        for ci, c in enumerate(sec["couplets"]):
            couplets.append({
                "gidx": len(couplets),
                "sec_idx": si,
                "sec_title": sec["title"],
                "c_idx": ci + 1,
                "m1": c["m1"],
                "m2": c["m2"],
                "summary": c["summary"],
                "n1": norm(c["m1"]),
                "n2": norm(c["m2"]),
            })

    seg_tris = [trigrams(norm(s["text"])) for s in segs]

    # Step 1: Match each section independently, then filter to sections truly present in this episode!
    sec_results = []  # (si, median_seg, chosen_matches_dict)
    for si, sec in enumerate(sections):
        sec_cs = [c for c in couplets if c["sec_idx"] == si]
        if not sec_cs:
            continue
        hits = []
        for c in sec_cs:
            t1, t2 = trigrams(c["n1"]), trigrams(c["n2"])
            bs, bk = 0.0, -1
            for k in range(ep_start_idx, len(segs)):
                wt = seg_tris[k] | (seg_tris[k + 1] if k + 1 < len(segs) else set())
                ov = ((len(t1 & wt) / max(1, len(t1))) + (len(t2 & wt) / max(1, len(t2)))) / 2.0
                if ov > bs:
                    bs, bk = ov, k
            if bs >= 0.40:
                hits.append(bk)
        if len(hits) < 2 and len(sec_cs) >= 3:
            continue
        if not hits:
            continue
        hits.sort()
        med = hits[len(hits) // 2]
        half_span = max(60, min(len(segs), int(len(sec_cs) * 1.15)))
        core = [k for k in hits if abs(k - med) <= half_span] or hits
        lo, hi = max(ep_start_idx, min(core) - 5), min(len(segs) - 1, max(core) + 5)

        valid = []
        for idx_c, c in enumerate(sec_cs):
            t1, t2 = trigrams(c["n1"]), trigrams(c["n2"])
            best = (0.0, -1, 0.0, 0.0)
            for k in range(lo, hi + 1):
                wt = seg_tris[k] | (seg_tris[k + 1] if k + 1 < len(segs) else set())
                if ((len(t1 & wt) / max(1, len(t1))) + (len(t2 & wt) / max(1, len(t2)))) / 2.0 < 0.22:
                    continue
                comb = segs[k]["text"] + (" " + segs[k + 1]["text"] if k + 1 < len(segs) else "")
                s1, _, _ = best_word_window_match(c["n1"], comb)
                s2, _, _ = best_word_window_match(c["n2"], comb)
                sc = (s1 + s2) / 2.0
                if sc > best[0]:
                    best = (sc, k, s1, s2)
            sc, k, s1, s2 = best
            if k >= 0 and min(s1, s2) >= 0.42 and (sc >= 0.56 or max(s1, s2) >= 0.72):
                s1_k = best_word_window_match(c["n1"], segs[k]["text"])[0]
                s1_k1 = best_word_window_match(c["n1"], segs[k + 1]["text"])[0] if k + 1 < len(segs) else 0.0
                exact_k = k + 1 if (s1_k1 > s1_k + 0.14) else k
                valid.append((idx_c, c, exact_k, sc))

        if not valid:
            continue
        # Weighted LIS within section
        m = len(valid)
        dp = [v[3] for v in valid]
        parent = [-1] * m
        for i in range(m):
            for j in range(i):
                if valid[j][2] <= valid[i][2] and dp[j] + valid[i][3] > dp[i]:
                    dp[i] = dp[j] + valid[i][3]
                    parent[i] = j
        cur = max(range(m), key=lambda i: dp[i])
        chosen = []
        while cur != -1:
            chosen.append(valid[cur])
            cur = parent[cur]
        chosen.reverse()

        # Section presence gate: require >= 25% of section, or >= 12 high-confidence couplets for long partial sections
        min_req = min(len(sec_cs), max(3, int(len(sec_cs) * 0.25)))
        mean_sc = sum(v[3] for v in chosen) / max(1, len(chosen))
        if len(chosen) < min_req and not (len(chosen) >= 12 and mean_sc >= 0.65):
            continue

        sec_matches = {}
        chosen_by_idx = {}
        for idx_c, c, exact_k, sc in chosen:
            chosen_by_idx[idx_c] = exact_k
            sec_matches[c["gidx"]] = {"seg": exact_k, "score": round(sc, 3)}

        # Sandwich recovery for re-quoted or lightly garbled couplets
        for idx_c, c in enumerate(sec_cs):
            if c["gidx"] in sec_matches:
                continue
            pm = [chosen_by_idx[j] for j in range(idx_c - 1, -1, -1) if j in chosen_by_idx]
            nm = [chosen_by_idx[j] for j in range(idx_c + 1, len(sec_cs)) if j in chosen_by_idx]
            if not pm or not nm:
                continue
            w_lo, w_hi = pm[0], nm[0]
            if w_hi - w_lo > 6:
                continue
            best_loc = (0.0, -1, 0.0, 0.0)
            for k in range(w_lo, min(len(segs) - 1, w_hi) + 1):
                comb = segs[k]["text"] + (" " + segs[k + 1]["text"] if k + 1 < len(segs) else "")
                s1, _, _ = best_word_window_match(c["n1"], comb)
                s2, _, _ = best_word_window_match(c["n2"], comb)
                sc = (s1 + s2) / 2.0
                if sc > best_loc[0]:
                    best_loc = (sc, k, s1, s2)
            if best_loc[1] >= 0 and min(best_loc[2], best_loc[3]) >= 0.36 and (best_loc[0] >= 0.50 or max(best_loc[2], best_loc[3]) >= 0.66):
                sec_matches[c["gidx"]] = {"seg": best_loc[1], "score": round(best_loc[0], 3)}

        ks_sorted = sorted(v["seg"] for v in sec_matches.values())
        sec_results.append((si, ks_sorted[len(ks_sorted) // 2], sec_matches))

    # Keep only monotonically ordered sections across the episode (LIS over sections by count)
    couplet_matches: dict[int, dict] = {}
    active_sec_indices = []
    if sec_results:
        m = len(sec_results)
        dp = [len(r[2]) for r in sec_results]
        parent = [-1] * m
        for i in range(m):
            for j in range(i):
                if sec_results[j][1] <= sec_results[i][1] + 2 and dp[j] + len(sec_results[i][2]) > dp[i]:
                    dp[i] = dp[j] + len(sec_results[i][2])
                    parent[i] = j
        cur = max(range(m), key=lambda i: dp[i])
        kept = []
        while cur != -1:
            kept.append(sec_results[cur])
            cur = parent[cur]
        kept.reverse()
        for si, _, sm in kept:
            active_sec_indices.append(si)
            couplet_matches.update(sm)

    # Remap active section indices cleanly to 0, 1, 2...
    sec_remap = {old_si: new_si for new_si, old_si in enumerate(active_sec_indices)}
    active_sections = [sections[old_si] for old_si in active_sec_indices]

    seg_to_cs: dict[int, list[int]] = {}
    for gidx, info in couplet_matches.items():
        seg_to_cs.setdefault(info["seg"], []).append(gidx)
    for k in seg_to_cs:
        seg_to_cs[k].sort()

    sec_first_seg = {}
    for old_si in active_sec_indices:
        gs = [c["gidx"] for c in couplets if c["sec_idx"] == old_si and c["gidx"] in couplet_matches]
        if gs:
            sec_first_seg[sec_remap[old_si]] = min(couplet_matches[g]["seg"] for g in gs)

    def sec_for_seg(k: int) -> int:
        cur = -1
        for new_si in sorted(sec_first_seg):
            if k >= sec_first_seg[new_si]:
                cur = new_si
        return cur

    ep_start_sec = segs[ep_start_idx]["start"] if ep_start_idx < len(segs) else 0.0
    items = []
    emitted = set()
    for k in range(ep_start_idx, len(segs)):
        s = segs[k]
        ep_a = round(max(0.0, s["start"] - ep_start_sec), 2)
        ep_b = round(max(0.0, s["end"] - ep_start_sec), 2)
        text = s["text"]
        cands = []
        for dk in (-1, 0, 1):
            cands.extend(seg_to_cs.get(k + dk, []))
        ivs = []
        for gidx in cands:
            c = couplets[gidx]
            for h in (c["n1"], c["n2"]):
                sc, a, b = best_word_window_match(h, text)
                if sc >= 0.55 and b > a:
                    ivs.append((a, b))
        ivs.sort()
        merged_iv = []
        for a, b in ivs:
            if merged_iv and a <= merged_iv[-1][1] + 3:
                merged_iv[-1] = (merged_iv[-1][0], max(merged_iv[-1][1], b))
            else:
                merged_iv.append((a, b))

        cov = sum(b - a for a, b in merged_iv) / max(1, len(text))
        prefix = text[: merged_iv[0][0]].strip() if merged_iv else ""
        suffix = text[merged_iv[-1][1] :].strip() if merged_iv else ""
        assigned = [g for g in seg_to_cs.get(k, []) if g not in emitted]

        if not assigned and cov < 0.45:
            cleaned = clean_commentary(text)
            if len(cleaned) >= 2:
                items.append({"id": len(items) + 1, "t": "c", "s": sec_for_seg(k), "a": ep_a, "b": ep_b, "txt": cleaned})
            continue

        t_cur = ep_a
        if len(prefix.split()) >= 5:
            t_mid = round(ep_a + (ep_b - ep_a) * (len(prefix) / max(1, len(text))), 2)
            items.append({"id": len(items) + 1, "t": "c", "s": sec_for_seg(k), "a": ep_a, "b": t_mid, "txt": clean_commentary(prefix)})
            t_cur = t_mid

        has_suf = len(suffix.split()) >= 5
        t_vend = round(ep_b - (ep_b - ep_a) * (len(suffix) / max(1, len(text))), 2) if has_suf else ep_b
        if assigned:
            span = max(0.5, t_vend - t_cur)
            for i_c, gidx in enumerate(assigned):
                emitted.add(gidx)
                c = couplets[gidx]
                items.append({
                    "id": len(items) + 1,
                    "t": "v",
                    "s": sec_remap[c["sec_idx"]],
                    "a": round(t_cur + span * (i_c / len(assigned)), 2),
                    "b": round(t_cur + span * ((i_c + 1) / len(assigned)), 2),
                    "n": c["c_idx"],
                    "m1": c["m1"],
                    "m2": c["m2"],
                    "tr": c["summary"],
                })
        if has_suf:
            items.append({"id": len(items) + 1, "t": "c", "s": sec_for_seg(k), "a": t_vend, "b": ep_b, "txt": clean_commentary(suffix)})

    # Smooth verse end times & re-number sequentially per section
    sec_v_cnt: dict[int, int] = {}
    for idx, it in enumerate(items, 1):
        it["id"] = idx
        if it["t"] == "v":
            sec_v_cnt[it["s"]] = sec_v_cnt.get(it["s"], 0) + 1
            it["n"] = sec_v_cnt[it["s"]]
    for i in range(len(items) - 1):
        if items[i]["t"] == "v" and 0.5 < (items[i + 1]["a"] - items[i]["b"]) <= 8.5:
            items[i]["b"] = round(items[i + 1]["a"] - 0.1, 2)

    chapters = [{"id": -1, "title": "مقدمه قسمت", "short": "مقدمه قسمت", "start": 0.0}]
    for new_si, sec in enumerate(active_sections):
        fv = next((x for x in items if x["t"] == "v" and x["s"] == new_si), None)
        if fv:
            short = re.sub(r"^بخش\s+\S+\s*-\s*", "", sec["title"]).strip()
            if len(short) > 26:
                short = short[:25].rstrip() + "…"
            chapters.append({"id": new_si, "title": sec["title"], "short": short, "start": fv["a"]})

    # Audit sandwiched lines
    audit = []
    for i, it in enumerate(items):
        if it["t"] != "c":
            continue
        pv = next((items[j] for j in range(i - 1, max(-1, i - 3), -1) if items[j]["t"] == "v"), None)
        nv = next((items[j] for j in range(i + 1, min(len(items), i + 3)) if items[j]["t"] == "v"), None)
        if pv and nv and (nv["a"] - pv["b"]) < 28:
            mm, ss = divmod(int(it["a"]), 60)
            audit.append(f"[{mm:02d}:{ss:02d}] {it['txt']}")

    return items, chapters, audit


def process_one(ep_num: int, rss_meta: dict, slugs: list[str]) -> None:
    t0 = time.time()
    ep_id = f"ep{ep_num:03d}"
    print(f"\n================ EPISODE {ep_num} ({rss_meta['title']}) ================", flush=True)

    # 1. Fetch Ganjoor categories
    sections = []
    for slug in slugs:
        sections.extend(fetch_ganjoor_cached(slug))

    # 2. Download raw MP3 (reuse existing npy if already decoded)
    raw_mp3 = CACHE / f"{ep_id}_raw.mp3"
    npy_path = CACHE / f"{ep_id}_16k.npy"
    clean_mp3 = CACHE / f"{ep_id}.mp3"
    if not raw_mp3.exists():
        print(f"  [Audio] Downloading {ep_id}...", flush=True)
        download_file(rss_meta["audioUrl"], raw_mp3)
    if npy_path.exists():
        total_dur = len(np.load(str(npy_path), mmap_mode="r")) / float(SR)
        print(f"  [Audio] Reusing decoded {total_dur/60:.2f} min (RSS dur={rss_meta['itunesDuration']/60:.2f} min)", flush=True)
    else:
        total_dur = decode_mp3_to_npy(raw_mp3, npy_path)
        print(f"  [Audio] Decoded {total_dur/60:.2f} min (RSS dur={rss_meta['itunesDuration']/60:.2f} min)", flush=True)

    # 3. Transcribe with 4 nice'd workers (fast ~5-6 min/ep, nice 10 yields to server.py)
    t_asr = time.time()
    segs = transcribe_parallel(npy_path, total_dur, workers=4)
    print(f"  [ASR] {len(segs)} segments in {time.time()-t_asr:.1f}s", flush=True)

    # Save raw transcript in cache for any future fine-tuning
    (CACHE / f"{ep_id}_vad.json").write_text(
        json.dumps({"duration": round(total_dur, 2), "segments": segs}, ensure_ascii=False),
        encoding="utf-8",
    )

    # 4. Detect pre-roll & post-roll ads & trim clean MP3 for local preview
    ep_start_idx = detect_preroll_end(segs, rss_meta["itunesDuration"], total_dur)
    ep_start_sec = segs[ep_start_idx]["start"] if ep_start_idx < len(segs) else 0.0
    ep_end_idx, ep_end_sec = detect_postroll_end(segs, ep_start_sec, rss_meta["itunesDuration"], total_dur)
    print(
        f"  [Trim] start=seg {ep_start_idx} ({ep_start_sec:.2f}s), end=seg {ep_end_idx}/{len(segs)} ({ep_end_sec:.2f}s) -> {clean_mp3.name}",
        flush=True,
    )
    trim_mp3(raw_mp3, clean_mp3, ep_start_sec, ep_end_sec)

    # 5. Align verses
    items, chapters, audit = align_episode(segs, sections, ep_start_idx, ep_end_idx)
    v_cnt = sum(1 for x in items if x["t"] == "v")
    c_cnt = sum(1 for x in items if x["t"] == "c")
    print(f"  [Align] {v_cnt} verses, {c_cnt} commentary, {len(chapters)-1} Shahnameh sections, {len(audit)} sandwiched lines", flush=True)

    # 6. Export epNNN.json + subtitles/epNNN.srt + update episodes/index.json immediately
    sub_titles = [ch["short"] for ch in chapters[1:4]]
    subtitle = "، ".join(sub_titles) if sub_titles else rss_meta["title"]

    ep_json = {
        "id": ep_id,
        "number": ep_num,
        "title": rss_meta["title"],
        "subtitle": subtitle,
        "podcast": "فردوسی‌خوانی",
        "host": "دکتر امیر خادم",
        "edition": "تصحیح دکتر جلال خالقی مطلق (چاپ انتشارات سخن)",
        "pubDate": rss_meta["pubDate"],
        "localAudioUrl": f"audio/{ep_id}.mp3",
        "audioUrl": rss_meta["audioUrl"],
        "episodeDuration": round(ep_end_sec - ep_start_sec, 2),
        "stats": {"verses": v_cnt, "commentary": c_cnt},
        "chapters": chapters,
        "items": items,
    }
    (REPO / "episodes" / f"{ep_id}.json").write_text(
        json.dumps(ep_json, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )

    srt_lines = []
    for idx, x in enumerate(items, 1):
        st = max(0.0, x["a"])
        et = max(st + 1.0, x["b"])
        body = f"«{x['m1']} / {x['m2']}»" if x["t"] == "v" else x["txt"]
        srt_lines.append(f"{idx}\n{fmt_srt(st)} --> {fmt_srt(et)}\n{body}\n")
    (REPO / "subtitles" / f"{ep_id}.srt").write_text("\n".join(srt_lines), encoding="utf-8")

    # Atomically update episodes/index.json
    idx_file = REPO / "episodes" / "index.json"
    catalog = json.loads(idx_file.read_text(encoding="utf-8"))
    catalog["episodes"] = [e for e in catalog["episodes"] if e["id"] != ep_id]
    catalog["episodes"].append({
        "id": ep_id,
        "number": ep_num,
        "title": rss_meta["title"],
        "subtitle": subtitle,
        "duration": ep_json["episodeDuration"],
        "verses": v_cnt,
        "commentary": c_cnt,
        "file": f"episodes/{ep_id}.json",
        "srt": f"subtitles/{ep_id}.srt",
    })
    catalog["episodes"].sort(key=lambda e: e["number"])
    idx_file.write_text(json.dumps(catalog, ensure_ascii=False, indent=2), encoding="utf-8")

    # Append audit log
    with open(CACHE / "batch_audit.log", "a", encoding="utf-8") as af:
        af.write(f"=== {ep_id} ({rss_meta['title']}): {v_cnt}v / {c_cnt}c / {len(chapters)-1}ch ===\n")
        for line in audit:
            af.write(f"  {line}\n")

    # Clean up large temp files (.npy & _raw.mp3) to save disk space
    for tmp in (npy_path, raw_mp3):
        if tmp.exists():
            tmp.unlink()

    print(f"  [DONE] {ep_id} published to app in {time.time()-t0:.1f}s!", flush=True)


def main():
    import argparse

    ap = argparse.ArgumentParser()
    ap.add_argument("--ep", type=int, nargs="*", help="Specific episode numbers to process")
    ap.add_argument("--range", type=int, nargs=2, metavar=("START", "END"), help="Inclusive episode range")
    ap.add_argument("--next", action="store_true", help="Process only the next missing episode")
    ap.add_argument("--force", action="store_true", help="Overwrite existing episode JSON")
    ap.add_argument("--continue-on-error", action="store_true", help="Log errors and continue remaining episodes")
    args = ap.parse_args()

    CACHE.mkdir(parents=True, exist_ok=True)
    rss_all = fetch_rss_all()
    plan = BATCH_PLAN
    if args.ep:
        wanted = set(args.ep)
        plan = [p for p in BATCH_PLAN if p[0] in wanted]
    elif args.range:
        lo, hi = args.range
        plan = [p for p in BATCH_PLAN if lo <= p[0] <= hi]

    done_any = False
    failures = []
    for ep_num, rss_idx, slugs in plan:
        ep_file = REPO / "episodes" / f"ep{ep_num:03d}.json"
        if ep_file.exists() and not args.force:
            print(f"Skipping ep{ep_num:03d} (already exists)", flush=True)
            continue
        meta = rss_all[rss_idx - 1]
        try:
            process_one(ep_num, meta, slugs)
            done_any = True
        except Exception as exc:
            print(f"  [ERROR] ep{ep_num:03d} failed: {exc}", flush=True)
            failures.append((ep_num, str(exc)))
            with open(CACHE / "batch_errors.log", "a", encoding="utf-8") as ef:
                ef.write(f"ep{ep_num:03d}: {exc}\n")
            if not args.continue_on_error:
                raise
        if args.next:
            return
    if failures:
        print(f"\nCOMPLETED WITH {len(failures)} FAILURE(S): {[f[0] for f in failures]}", flush=True)
    elif not args.next:
        print("\nALL REQUESTED EPISODES COMPLETE!", flush=True)
    elif not done_any:
        print("\nNO REMAINING EPISODES TO PROCESS!", flush=True)


if __name__ == "__main__":
    main()
