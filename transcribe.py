import io
import json
import sys
from pathlib import Path

from faster_whisper import WhisperModel

cache = str(Path(__file__).resolve().parent / ".models")
setup = sys.argv[1:] == ["--setup"]
model = WhisperModel(
    "tiny",
    device="cpu",
    compute_type="int8",
    download_root=cache,
    local_files_only=not setup,
)
if setup:
    print("Local speech model ready.")
else:
    audio = io.BytesIO(sys.stdin.buffer.read())
    segments, _ = model.transcribe(audio, vad_filter=True)
    print(
        json.dumps(
            {"text": " ".join(segment.text.strip() for segment in segments).strip()}
        )
    )
