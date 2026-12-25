#!/usr/bin/env python3
"""
Reusable episode captioning & Shahnameh verse-alignment pipeline
for the Reading Ferdowsi (فردوسی‌خوانی) podcast.

Usage example (for Episode 2: Hooshang, Tahmuras & Jamshid):
    python pipeline/process_episode.py \
        --episode 2 \
        --ganjoor hooshang tahmoores jamshid

What it does:
1. Looks up the episode in the official Reading Ferdowsi Acast RSS feed.
2. Downloads & decodes the MP3 audio (skipping corrupted stitched frames).
3. Runs VAD-segmented Persian speech-to-text using Taraneh-WBase (CTranslate2 int8).
4. Fetches the canonical Shahnameh sections & plain-Persian summaries from api.ganjoor.net.
5. Aligns spoken segments with canonical Shahnameh couplets via weighted LIS.
6. Writes episodes/epNNN.json, subtitles/epNNN.srt, and updates episodes/index.json.
"""

from __future__ import annotations

import argparse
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

RSS_URL = "https://feeds.acast.com/public/shows/reading-ferdowsi"
MODEL_HF = "areffarhadi/Taraneh-WBase"
SR = 16000

DIAC = re.compile(r"[\u064B-\u065F\u0670\u0640\u200c\u200d]")
NON_FA = re.compile(r"[^آاآبپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی]")
PERSIAN_DIGITS = str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹")

CLEAN_RULES = [
    (r"فردوسی\s+خانی", "فردوسی‌خوانی"),
    (r"شاهنامه\s+خانی", "شاهنامه‌خوانی"),
    (r"گریه\s*و\s*مرد|گریومرد|گریومرز|گیومرد|گیو\s+مرد", "گیومرت"),
    (r"کیومرز", "کیومرث"),
    (r"خزران\s+دیو", "خزروان دیو"),
    (r"هوشند\b", "هوشنگ"),
    (r"خدا\s+نگه\s+دار", "خدانگهدار"),
    (r"\b(\S+)\s+های\b", r"\1‌های"),
    (r"\b(\S+)\s+هاست\b", r"\1‌هاست"),
    (r"\b(\S+)\s+ها\b", r"\1‌ها"),
    (
        r"\bمی\s*(کنم|کنی|کنه|کنیم|کنید|کنن|کنند|شه|شد|شده|شود|شوند|تونم|تونی|تونه|تونیم|تونید|تونن|تونند|خوام|خواد|گم|گه|گیم|گوید|خونم|خونه|بینم|بینه|بینیم|دونم|دونه|رسه|رسد)\b",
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


def fetch_rss_episode(episode_num: int) -> dict:
    req = urllib.request.Request(RSS_URL, headers={"User-Agent": "Mozilla/5.0"})
    root = ET.fromstring(urllib.request.urlopen(req, timeout=20).read())
    items = list(reversed(root.findall(".//item")))  # Chronological order (ep 1 first)
    if episode_num < 1 or episode_num > len(items):
        raise ValueError(f"Episode {episode_num} out of range (1..{len(items)})")
    it = items[episode_num - 1]
    enc = it.find("enclosure")
    return {
        "number": episode_num,
        "title": (it.findtext("title") or f"قسمت {episode_num}").strip(),
        "pubDate": (it.findtext("pubDate") or "").strip(),
        "audioUrl": enc.attrib["url"] if enc is not None else "",
        "itunesDuration": parse_itunes_duration(
            it.findtext("{http://www.itunes.com/dtds/podcast-1.0.dtd}duration")
        ),
    }


def fetch_ganjoor_sections(slugs: list[str]) -> list[dict]:
    sections = []
    for slug in slugs:
        u = f"https://api.ganjoor.net/api/ganjoor/page?url=/ferdousi/shahname/{slug}"
        d = json.loads(urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0"}), timeout=20).read())
        cat_id = d["poetOrCat"]["cat"]["id"]
        u2 = f"https://api.ganjoor.net/api/ganjoor/cat/{cat_id}?poems=true"
        d2 = json.loads(urllib.request.urlopen(urllib.request.Request(u2, headers={"User-Agent": "Mozilla/5.0"}), timeout=20).read())
        for p in d2["cat"]["poems"]:
            pid = p["id"]
            pu = f"https://api.ganjoor.net/api/ganjoor/poem/{pid}?catInfo=false&catPoems=false&rhymes=false&recitations=false&images=false&songs=false&comments=false&navigation=false"
            pd = json.loads(urllib.request.urlopen(urllib.request.Request(pu, headers={"User-Agent": "Mozilla/5.0"}), timeout=25).read())
            verses = pd.get("verses") or []
            couplets = []
            for i in range(0, len(verses), 2):
                m1 = verses[i]["text"].replace("کیومرث", "گیومرت").strip()
                m2 = (verses[i + 1]["text"] if i + 1 < len(verses) else "").replace("کیومرث", "گیومرت").strip()
                summary = (verses[i].get("coupletSummary") or "").replace("کیومرث", "گیومرت").strip()
                couplets.append({"m1": m1, "m2": m2, "summary": summary})
            sections.append({"id": pid, "title": pd["title"].replace("کیومرث", "گیومرت"), "couplets": couplets})
            time.sleep(0.2)
    return sections


def ensure_ct2_model(cache_dir: Path) -> Path:
    ct2_dir = cache_dir / "taraneh-wbase-ct2"
    if (ct2_dir / "model.bin").exists() and (ct2_dir / "tokenizer.json").exists():
        return ct2_dir
    ct2_dir.mkdir(parents=True, exist_ok=True)
    print(f"Converting {MODEL_HF} to CTranslate2 int8 (one-time setup)...", flush=True)
    subprocess.run(
        [
            "ct2-transformers-converter",
            "--model",
            MODEL_HF,
            "--output_dir",
            str(ct2_dir),
            "--quantization",
            "int8",
            "--copy_files",
            "preprocessor_config.json",
            "tokenizer_config.json",
            "vocab.json",
            "merges.txt",
            "normalizer.json",
            "special_tokens_map.json",
            "added_tokens.json",
            "--force",
        ],
        check=True,
    )
    from transformers import AutoTokenizer

    AutoTokenizer.from_pretrained(MODEL_HF).save_pretrained(str(ct2_dir))
    return ct2_dir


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
    audio = np.concatenate(chunks)
    np.save(str(npy_path), audio)
    return len(audio) / float(SR)


def _transcribe_worker(args):
    idx, start_sec, end_sec, npy_path, ct2_dir = args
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

    model = WhisperModel(ct2_dir, device="cpu", compute_type="int8", cpu_threads=1)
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
    print(f"[Worker {idx}] transcribed {len(out)} segments", flush=True)
    return out


def transcribe_parallel(npy_path: Path, ct2_dir: Path, total_sec: float, workers: int) -> list[dict]:
    chunk = total_sec / workers
    tasks = [(i, i * chunk, min(total_sec, (i + 1) * chunk), str(npy_path), str(ct2_dir)) for i in range(workers)]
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


def detect_preroll_end(segs: list[dict], expected_ep_dur: float, total_dur: float) -> int:
    """Detect dynamic Acast pre-roll by looking for the podcast title announcement or duration diff."""
    approx_offset = max(0.0, total_dur - expected_ep_dur) if expected_ep_dur > 60 else 0.0
    if approx_offset < 15.0:
        return 0
    for i, s in enumerate(segs):
        if abs(s["start"] - approx_offset) <= 45 and ("فردوسی" in s["text"] and "قسمت" in s["text"]):
            return i
    # Fallback to first segment near approx_offset
    for i, s in enumerate(segs):
        if s["start"] >= approx_offset - 5:
            return i
    return 0


def align_episode(segs: list[dict], sections: list[dict], ep_start_idx: int) -> tuple[list[dict], list[dict]]:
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
    couplet_matches: dict[int, dict] = {}

    for si, sec in enumerate(sections):
        sec_cs = [c for c in couplets if c["sec_idx"] == si]
        hits = []
        for c in sec_cs:
            t1, t2 = trigrams(c["n1"]), trigrams(c["n2"])
            bs, bk = 0.0, -1
            for k in range(ep_start_idx, len(segs)):
                wt = seg_tris[k] | (seg_tris[k + 1] if k + 1 < len(segs) else set())
                ov = ((len(t1 & wt) / max(1, len(t1))) + (len(t2 & wt) / max(1, len(t2)))) / 2.0
                if ov > bs:
                    bs, bk = ov, k
            if bs >= 0.38:
                hits.append(bk)
        if not hits:
            continue
        hits.sort()
        med = hits[len(hits) // 2]
        core = [k for k in hits if abs(k - med) <= 45] or hits
        lo, hi = max(ep_start_idx, min(core) - 3), min(len(segs) - 1, max(core) + 3)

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
        for _, c, exact_k, sc in chosen:
            couplet_matches[c["gidx"]] = {"seg": exact_k, "score": round(sc, 3)}

    seg_to_cs: dict[int, list[int]] = {}
    for gidx, info in couplet_matches.items():
        seg_to_cs.setdefault(info["seg"], []).append(gidx)
    for k in seg_to_cs:
        seg_to_cs[k].sort()

    sec_first_seg = {}
    for si in range(len(sections)):
        gs = [c["gidx"] for c in couplets if c["sec_idx"] == si and c["gidx"] in couplet_matches]
        if gs:
            sec_first_seg[si] = min(couplet_matches[g]["seg"] for g in gs)

    def sec_for_seg(k: int) -> int:
        cur = -1
        for si in sorted(sec_first_seg):
            if k >= sec_first_seg[si]:
                cur = si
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
                if sc >= 0.56 and b > a:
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
            items.append({"id": len(items) + 1, "t": "c", "s": sec_for_seg(k), "a": ep_a, "b": ep_b, "txt": clean_commentary(text)})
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
                    "s": c["sec_idx"],
                    "a": round(t_cur + span * (i_c / len(assigned)), 2),
                    "b": round(t_cur + span * ((i_c + 1) / len(assigned)), 2),
                    "n": c["c_idx"],
                    "m1": c["m1"],
                    "m2": c["m2"],
                    "tr": c["summary"],
                })
        if has_suf:
            items.append({"id": len(items) + 1, "t": "c", "s": sec_for_seg(k), "a": t_vend, "b": ep_b, "txt": clean_commentary(suffix)})

    chapters = [{"id": -1, "title": "مقدمه پادکست", "short": "مقدمه پادکست", "start": 0.0}]
    for si, sec in enumerate(sections):
        first_v = next((x for x in items if x["t"] == "v" and x["s"] == si), None)
        if first_v:
            short = re.sub(r"^بخش\s+\S+\s*-\s*", "", sec["title"])[:26]
            chapters.append({"id": si, "title": sec["title"], "short": short, "start": first_v["a"]})

    return items, chapters


def load_custom_text_file(path: Path) -> list[dict]:
    """Load a local Khaleghi-Motlagh text file formatted as `## Section Title` + `m1 | m2` lines."""
    sections = []
    cur = {"id": 1, "title": "بخش ۱", "couplets": []}
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line:
            continue
        if line.startswith("##"):
            if cur["couplets"]:
                sections.append(cur)
            cur = {"id": len(sections) + 1, "title": line.lstrip("#").strip(), "couplets": []}
        elif "|" in line or "/" in line:
            sep = "|" if "|" in line else "/"
            parts = [p.strip() for p in line.split(sep, 1)]
            cur["couplets"].append({"m1": parts[0], "m2": parts[1], "summary": ""})
    if cur["couplets"]:
        sections.append(cur)
    return sections


def main():
    parser = argparse.ArgumentParser(description="Generate synced Persian captions for a Reading Ferdowsi episode.")
    parser.add_argument("--episode", type=int, required=True, help="Episode number in chronological order (1 = مقدمه و گیومرت, 2 = هوشنگ و جمشید, ...)")
    parser.add_argument("--ganjoor", nargs="*", default=[], help="Ganjoor Shahnameh category slugs (e.g. hooshang tahmoores jamshid)")
    parser.add_argument("--text-file", type=Path, default=None, help="Optional local Shahnameh text file (e.g. Khaleghi-Motlagh Sokhan edition, `## Title` + `m1 | m2`)")
    parser.add_argument("--workers", type=int, default=min(4, os.cpu_count() or 2), help="Parallel CPU workers for transcription")
    parser.add_argument("--cache-dir", type=Path, default=Path(".cache"), help="Directory for downloaded audio & CT2 model")
    args = parser.parse_args()
    if not args.text_file and not args.ganjoor:
        parser.error("Provide either --ganjoor slugs or --text-file path.")

    repo_root = Path(__file__).resolve().parent.parent
    args.cache_dir.mkdir(parents=True, exist_ok=True)
    ep_id = f"ep{args.episode:03d}"

    print(f"1/5 Fetching RSS metadata for Episode {args.episode}...", flush=True)
    meta = fetch_rss_episode(args.episode)
    print(f"    Title: {meta['title']}", flush=True)

    mp3_path = args.cache_dir / f"{ep_id}_raw.mp3"
    npy_path = args.cache_dir / f"{ep_id}_16k.npy"
    if not mp3_path.exists():
        print("2/5 Downloading podcast audio...", flush=True)
        urllib.request.urlretrieve(meta["audioUrl"], str(mp3_path))
    total_dur = decode_mp3_to_npy(mp3_path, npy_path)
    print(f"    Decoded audio: {total_dur/60:.2f} min", flush=True)

    print("3/5 Transcribing in Persian with Taraneh-WBase...", flush=True)
    ct2_dir = ensure_ct2_model(args.cache_dir)
    segs = transcribe_parallel(npy_path, ct2_dir, total_dur, args.workers)

    if args.text_file:
        print(f"4/5 Loading custom Shahnameh text from {args.text_file}...", flush=True)
        sections = load_custom_text_file(args.text_file)
    else:
        print(f"4/5 Fetching canonical Shahnameh verses from Ganjoor ({', '.join(args.ganjoor)})...", flush=True)
        sections = fetch_ganjoor_sections(args.ganjoor)

    print("5/5 Aligning verses & exporting JSON + SRT...", flush=True)
    ep_start_idx = detect_preroll_end(segs, meta["itunesDuration"], total_dur)
    ep_start_sec = segs[ep_start_idx]["start"] if ep_start_idx < len(segs) else 0.0
    items, chapters = align_episode(segs, sections, ep_start_idx)

    # Audit any commentary sandwiched tightly between two verses (likely edition differences!)
    sandwiched = []
    for i, it in enumerate(items):
        if it["t"] != "c":
            continue
        pv = next((items[j] for j in range(i - 1, max(-1, i - 3), -1) if items[j]["t"] == "v"), None)
        nv = next((items[j] for j in range(i + 1, min(len(items), i + 3)) if items[j]["t"] == "v"), None)
        if pv and nv and (nv["a"] - pv["b"]) < 30:
            sandwiched.append((it["a"], it["txt"]))
    if sandwiched:
        print(f"    [Audit] {len(sandwiched)} lines between verses may be edition-specific couplets (review if needed):")
        for t_s, txt in sandwiched[:10]:
            m, s_rem = divmod(int(t_s), 60)
            print(f"      [{m:02d}:{s_rem:02d}] {txt}")

    ep_json = {
        "id": ep_id,
        "number": args.episode,
        "title": meta["title"],
        "subtitle": " · ".join(s["title"] for s in sections[:2]),
        "podcast": "فردوسی‌خوانی",
        "host": "دکتر امیر خادم",
        "edition": "تصحیح دکتر جلال خالقی مطلق (چاپ انتشارات سخن)",
        "pubDate": meta["pubDate"],
        "localAudioUrl": f"audio/{ep_id}.mp3",
        "audioUrl": meta["audioUrl"],
        "episodeDuration": round(total_dur - ep_start_sec, 2),
        "stats": {
            "verses": sum(1 for x in items if x["t"] == "v"),
            "commentary": sum(1 for x in items if x["t"] == "c"),
        },
        "chapters": chapters,
        "items": items,
    }

    ep_file = repo_root / "episodes" / f"{ep_id}.json"
    ep_file.write_text(json.dumps(ep_json, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # Export clean 0-based SRT
    srt_file = repo_root / "subtitles" / f"{ep_id}.srt"
    srt_lines = []
    for idx, x in enumerate(items, 1):
        st = max(0.0, x["a"])
        et = max(st + 1.0, x["b"])
        body = f"«{x['m1']} / {x['m2']}»" if x["t"] == "v" else x["txt"]
        srt_lines.append(f"{idx}\n{fmt_srt(st)} --> {fmt_srt(et)}\n{body}\n")
    srt_file.write_text("\n".join(srt_lines), encoding="utf-8")

    # Update episodes/index.json manifest
    idx_file = repo_root / "episodes" / "index.json"
    catalog = json.loads(idx_file.read_text(encoding="utf-8"))
    catalog["episodes"] = [e for e in catalog["episodes"] if e["id"] != ep_id]
    catalog["episodes"].append({
        "id": ep_id,
        "number": args.episode,
        "title": meta["title"],
        "subtitle": ep_json["subtitle"],
        "duration": ep_json["episodeDuration"],
        "verses": ep_json["stats"]["verses"],
        "commentary": ep_json["stats"]["commentary"],
        "file": f"episodes/{ep_id}.json",
        "srt": f"subtitles/{ep_id}.srt",
    })
    catalog["episodes"].sort(key=lambda e: e["number"])
    idx_file.write_text(json.dumps(catalog, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Done! Wrote {ep_file.name} ({ep_json['stats']['verses']} verses, {ep_json['stats']['commentary']} commentary) and {srt_file.name}.", flush=True)


if __name__ == "__main__":
    main()
