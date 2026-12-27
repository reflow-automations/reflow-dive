"""Persistent local speech-to-text worker for the Reflow Dive.

Loads a faster-whisper model once and keeps it warm, then transcribes one audio
file per line read from stdin, writing one JSON object per line to stdout. Kept
warm on purpose: reloading the model per request is what makes local Whisper
feel slow, so speech.mjs spawns this once and streams paths to it.

Protocol:
  stdin  : one absolute audio-file path per line, or {"path": "...", "words": "..."} with
           names that are likely in it, such as those on the screen
  stdout : {"ready": true}            once, when the model is loaded
           {"text": "...", "sure": x} per transcribed path (text may be ""). x is how sure the
                                      model was of its words: 0 is certain, -1 is a guess
           {"error": "..."}           if a single transcription failed

Model and compute type come from the environment so you can tune them:
  CLAUDE_DIVE_WHISPER_MODEL   default "base.en"  (tiny.en is faster, small.en sharper)
  CLAUDE_DIVE_LANGUAGE        nl on Windows, en on a Mac
  CLAUDE_DIVE_WHISPER_COMPUTE default "int8"     (int8 is fast on Apple Silicon CPU)
"""

import json
import os
import sys


def main() -> int:
    # Windows would otherwise read the path in an old code page.
    sys.stdin.reconfigure(encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")
    try:
        from faster_whisper import WhisperModel
    except Exception as exc:  # noqa: BLE001 - report and exit, speech.mjs reports it
        sys.stdout.write(json.dumps({"error": f"faster-whisper not available: {exc}"}) + "\n")
        sys.stdout.flush()
        return 1

    # The Windows installer puts a checked model here. Then nothing is fetched at start.
    home = os.path.join(os.path.expanduser("~"), ".claude-dive")
    language = os.environ.get("CLAUDE_DIVE_LANGUAGE") or ("nl" if sys.platform == "win32" else "en")
    # The small English model knows no other language.
    local = os.path.join(home, "model" if language == "en" else "model-nl")
    has_local = os.path.isfile(os.path.join(local, "model.bin"))
    model_name = os.environ.get("CLAUDE_DIVE_WHISPER_MODEL") or (local if has_local else "base.en" if language == "en" else "small")
    compute = os.environ.get("CLAUDE_DIVE_WHISPER_COMPUTE", "int8")
    model, where = None, "cpu"
    # The large model on the video card, when videokaart.ps1 has set that up. When the card is
    # full or its driver does not work, the small one on the processor takes over.
    # The quick one next to it is only worth it on the card, and never takes the place of the other.
    quick = "--quick" in sys.argv
    large, cuda = os.path.join(home, "model-turbo" if quick else "model-gpu"), os.path.join(home, "cuda")
    if model_name == local and language != "en" and os.path.isfile(os.path.join(large, "model.bin")):
        try:
            import ctypes

            import numpy

            os.add_dll_directory(cuda)
            for name in ("cublasLt64_12.dll", "cublas64_12.dll"):
                ctypes.WinDLL(os.path.join(cuda, name))
            model = WhisperModel(large, device="cuda", compute_type="int8_float16")
            # The first time takes longer, and shows whether it really works.
            list(model.transcribe(numpy.zeros(16000, dtype="float32"), language=language)[0])
            model_name, where = large, "video card"
        except Exception as exc:  # noqa: BLE001
            model = None
            sys.stdout.write(json.dumps({"note": f"the video card cannot be used, so the small model listens: {exc}"[:300]}) + "\n")
    if quick and model is None:
        sys.stdout.write(json.dumps({"error": "the quick model needs the video card"}) + "\n")
        sys.stdout.flush()
        return 1
    try:
        model = model or WhisperModel(model_name, device="cpu", compute_type=compute)
    except Exception as exc:  # noqa: BLE001
        sys.stdout.write(json.dumps({"error": f"could not load model {model_name}: {exc}"}) + "\n")
        sys.stdout.flush()
        return 1

    # Names it would not guess by itself. The user can add their own to words.txt.
    hotwords = "Claude Code, Reflow Dive, Claude, Slack, VS Code, Chrome, Kladblok, Notepad"
    if language == "nl":
        hotwords += ", WhatsApp, ClickUp, Supabase, n8n, Vercel, Gmail, YouTube, Spotify, LinkedIn, tabblad"
    try:
        with open(os.path.join(home, "words.txt"), encoding="utf-8-sig") as file:
            own = [word.strip() for word in file if word.strip() and not word.startswith("#")]
        hotwords = ", ".join([hotwords, *own])[:600]
    except OSError:
        pass
    # Commands are short, so each one stands on its own and needs no times.
    accuracy = {"beam_size": 1} if language == "en" else {"beam_size": 5, "without_timestamps": True, "condition_on_previous_text": False}
    # One try. The library tries a clip it heard badly up to five times more, with chance in it:
    # that takes long, and can make up words that nobody said.
    accuracy["temperature"] = 0.0

    sys.stdout.write(json.dumps({"ready": True, "model": os.path.basename(model_name), "where": where}) + "\n")
    sys.stdout.flush()

    for line in sys.stdin:
        # PowerShell puts a byte order mark in front of the first line.
        path = line.strip().lstrip("\ufeff")
        if not path:
            continue
        words = ""
        try:
            if path.startswith("{"):
                asked = json.loads(path)
                path, words = asked["path"], str(asked.get("words") or "")[:420]
            # listen.mjs already trimmed silence around the utterance, so
            # no vad_filter here (it would add an onnxruntime dependency for no
            # gain). The language is pinned: guessing it goes wrong on short phrases.
            segments, _info = model.transcribe(path, language=language, hotwords=", ".join(filter(None, [words, hotwords])), **accuracy)
            segments = list(segments)
            text = "".join(seg.text for seg in segments).strip()
            # On a noise it can give back the names it was told to listen for. Nobody says those in a row.
            known = {word.strip().lower() for word in f"{words}, {hotwords}".split(",")}
            parts = [part.strip(" .!?").lower() for part in text.split(",") if part.strip(" .!?")]
            if len(parts) >= 3 and sum(part in known for part in parts) >= len(parts) - 1:
                text = ""
            sure = min((seg.avg_logprob for seg in segments), default=0.0)
            sys.stdout.write(json.dumps({"text": text, "sure": round(sure, 3)}) + "\n")
        except Exception as exc:  # noqa: BLE001 - one bad clip must not kill the worker
            sys.stdout.write(json.dumps({"error": str(exc)}) + "\n")
        finally:
            sys.stdout.flush()
            try:
                os.unlink(path)
            except OSError:
                pass

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
