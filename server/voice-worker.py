"""Private voice worker for Jessica. Only the WebUI exposes authenticated routes."""
import json
import os
import socketserver
import threading
from http.server import BaseHTTPRequestHandler
from pathlib import Path

import numpy as np
from faster_whisper import WhisperModel

config = Path.home() / ".config/jessica-webui"
socket_path = config / "voice.sock"
model = WhisperModel(os.getenv("JESSICA_MODEL", "small"), device="cpu",
                     compute_type="int8", cpu_threads=4, local_files_only=True)
inference = threading.Lock()


def recognize(wav, language):
    if not 44 < len(wav) <= 1920044 or wav[:4] != b"RIFF":
        return {"error": "invalid"}
    samples = np.frombuffer(wav, dtype="<i2", offset=44).astype(np.float32) / 32768
    with inference:
        segments, _ = model.transcribe(
            samples, language=language, beam_size=1, temperature=0, hotwords="Jessica",
            vad_filter=True, vad_parameters={"min_silence_duration_ms": 500},
            condition_on_previous_text=False,
        )
        text = "".join(s.text for s in segments).strip()
    return {"text": text}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        self.connection.settimeout(15)
        try:
            size = int(self.headers["Content-Length"])
            if self.path not in ("/stt/vi", "/stt/en") or not 0 < size <= 1920044:
                self.send_error(400)
                return
            body = self.rfile.read(size)
            result = recognize(body, self.path[-2:])
        except Exception as exc:
            print(self.path, type(exc).__name__, flush=True)
            result = {"error": "worker"}
        data = json.dumps(result).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


if __name__ == "__main__":
    os.umask(0o077)
    socket_path.unlink(missing_ok=True)
    with socketserver.ThreadingUnixStreamServer(str(socket_path), Handler) as server:
        server.serve_forever()
