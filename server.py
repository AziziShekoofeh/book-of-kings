#!/usr/bin/env python3
"""
Lightweight local development server for Ferdowsi Captions PWA.
Supports HTTP Range requests (206 Partial Content) for smooth audio seeking
on Safari, Chrome, iOS, and Android, and serves cached episode audio from .cache/.
"""

import argparse
import os
import re
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
RANGE_RE = re.compile(r"bytes=(\d*)-(\d*)")


class RangeRequestHandler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def translate_path(self, path: str) -> str:
        clean = path.split("?", 1)[0].split("#", 1)[0]
        if clean.startswith("/audio/"):
            fname = os.path.basename(clean[len("/audio/"):])
            cached = ROOT / ".cache" / fname
            if cached.is_file():
                return str(cached)
        return super().translate_path(path)

    def end_headers(self) -> None:
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def send_head(self):
        path = self.translate_path(self.path)
        if os.path.isdir(path):
            return super().send_head()
        if not os.path.isfile(path):
            self.send_error(HTTPStatus.NOT_FOUND, "File not found")
            return None

        ctype = self.guess_type(path)
        if path.endswith(".mp3"):
            ctype = "audio/mpeg"
        elif path.endswith(".webmanifest"):
            ctype = "application/manifest+json"

        fsize = os.path.getsize(path)
        range_hdr = self.headers.get("Range")
        if range_hdr:
            m = RANGE_RE.match(range_hdr.strip())
            if m:
                start_s, end_s = m.groups()
                start = int(start_s) if start_s else 0
                end = int(end_s) if end_s else fsize - 1
                if start >= fsize:
                    self.send_response(HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
                    self.send_header("Content-Range", f"bytes */{fsize}")
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return None
                # Cap individual Range responses for audio files to 2 MB so
                # reverse proxies with a 4 MB response limit never truncate playback.
                max_chunk = 2 * 1024 * 1024
                if ctype == "audio/mpeg":
                    end = min(end, start + max_chunk - 1)
                end = min(end, fsize - 1)
                length = end - start + 1
                f = open(path, "rb")
                f.seek(start)
                self.send_response(HTTPStatus.PARTIAL_CONTENT)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Range", f"bytes {start}-{end}/{fsize}")
                self.send_header("Content-Length", str(length))
                self.end_headers()
                self._range_remaining = length
                return f

        self._range_remaining = None
        f = open(path, "rb")
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(fsize))
        self.end_headers()
        return f

    def copyfile(self, source, outputfile) -> None:
        rem = getattr(self, "_range_remaining", None)
        if rem is None:
            try:
                super().copyfile(source, outputfile)
            except (BrokenPipeError, ConnectionResetError):
                pass
            return
        bufsize = 64 * 1024
        while rem > 0:
            chunk = source.read(min(bufsize, rem))
            if not chunk:
                break
            try:
                outputfile.write(chunk)
            except (BrokenPipeError, ConnectionResetError):
                break
            rem -= len(chunk)


def main() -> None:
    parser = argparse.ArgumentParser(description="Run Ferdowsi Captions local dev server with HTTP Range audio support.")
    parser.add_argument("--host", default="0.0.0.0")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    os.chdir(ROOT)
    server = ThreadingHTTPServer((args.host, args.port), RangeRequestHandler)
    print(f"Serving Ferdowsi Captions on http://{args.host}:{args.port} (Range audio enabled)", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
