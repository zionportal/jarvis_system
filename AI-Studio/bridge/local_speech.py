"""Bounded owner-requested speech via the two installed Windows desktop voices."""
import base64
import io
import json
import os
from pathlib import Path
import subprocess
import threading
import wave


VOICES = {"Zira": "Microsoft Zira Desktop", "David": "Microsoft David Desktop"}
# Fixed script only. JSON travels via stdin. Text is never shell input, SSML,
# command-line data, a filename or a log entry.
SYNTHESIZE = r"""$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Speech
$request=ConvertFrom-Json -InputObject ([Console]::In.ReadToEnd())
$voice=New-Object System.Speech.Synthesis.SpeechSynthesizer
$stream=New-Object System.IO.MemoryStream
try {
  $voice.SelectVoice([string]$request.voice)
  $voice.Rate=[int]$request.rate
  $format=[System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(16000,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono)
  $voice.SetOutputToAudioStream($stream,$format)
  $voice.Speak([string]$request.text)
  $voice.SetOutputToNull()
  [Console]::OpenStandardOutput().Write($stream.GetBuffer(),0,$stream.Length)
} finally {
  $voice.Dispose()
  $stream.Dispose()
}"""
slot = threading.Lock()


def params(query):
    if not isinstance(query, str) or len(query) > 1200:
        raise ValueError()
    args = json.loads(query)
    if not isinstance(args, dict) or args.keys() != {"voice", "text", "speed"}:
        raise ValueError()
    text, speed, voice = args["text"], args["speed"], args["voice"]
    if (not isinstance(text, str) or not text.strip() or len(text) > 155
            or not isinstance(voice, str) or voice not in VOICES
            or type(speed) not in (int, float) or not 0.6 <= speed <= 1.5):
        raise ValueError()
    return {"voice": VOICES[voice], "rate": round((speed - 1) * 10), "text": text}


def speak(query):
    data = params(query)
    if not slot.acquire(blocking=False):
        return {"error": "Jupiter is already rendering another passage. Try again shortly."}
    try:
        shell = Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
        result = subprocess.run(
            [str(shell), "-NoProfile", "-NonInteractive", "-Command", SYNTHESIZE],
            input=json.dumps(data).encode("ascii"), stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            timeout=15, creationflags=subprocess.CREATE_NO_WINDOW, check=True)
        if not result.stdout or len(result.stdout) % 2:
            raise ValueError()
        # Fifteen seconds of mono PCM. The client splits unusually slow passages.
        if len(result.stdout) > 480_000:
            return {"split": True}
        stream = io.BytesIO()
        with wave.open(stream, "wb") as wav:
            wav.setparams((1, 2, 16000, 0, "NONE", ""))
            wav.writeframes(result.stdout)
        return {"audio": base64.b64encode(stream.getvalue()).decode("ascii")}
    except (OSError, ValueError, subprocess.SubprocessError):
        return {"error": "Jupiter could not render this voice. Check the installed desktop voices."}
    finally:
        slot.release()
