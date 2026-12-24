"""Offline Vietnamese and US English speech for Jessica."""
import base64
import io
import json
import os
import socketserver
import wave
from http.server import BaseHTTPRequestHandler
from pathlib import Path

from piper_tts import PiperVoice
from functools import lru_cache

home = Path.home()
socket = home / ".config/jessica-webui/piper.sock"
models = {
    "vi": "vi_VN-vais1000-medium",
    "en": "en_US-lessac-medium",
}


@lru_cache(maxsize=2)
def load_voice(key):
    return PiperVoice.load(home / ".local/share/jessica-tts" / (models[key] + ".onnx"))


load_voice("vi")
load_voice("en")


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        self.connection.settimeout(10)
        try:
            size = int(self.headers["Content-Length"])
            if self.path not in ("/tts/vi", "/tts/en") or not 0 < size <= 4096:
                self.send_error(400)
                return
            payload = json.loads(self.rfile.read(size))
            text = payload["text"]
            voice = load_voice(self.path[-2:])
            if not isinstance(text, str) or not 0 < len(text.strip()) <= 300:
                self.send_error(400)
                return
            buffer = io.BytesIO()
            with wave.open(buffer, "wb") as output:
                voice.synthesize_wav(text, output)
            if buffer.tell() <= 44:
                raise ValueError("Empty speech")
            result = {"audioContent": base64.b64encode(buffer.getvalue()).decode("ascii")}
        except Exception as exc:
            print(type(exc).__name__, flush=True)
            result = {"error": "piper"}
        data = json.dumps(result).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


if __name__ == "__main__":
    os.umask(0o077)
    socket.unlink(missing_ok=True)
    # Serialize inference on the shared CPU and keep the model warm.
    with socketserver.UnixStreamServer(str(socket), Handler) as server:
        server.serve_forever()
