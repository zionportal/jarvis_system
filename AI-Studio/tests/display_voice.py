"""Opt-in Jupiter exercise for the regular mic button with synthetic audio only."""
import base64
import json
import os
from pathlib import Path
from runpy import run_path
import subprocess

BRIDGE = Path(__file__).resolve().parents[1] / "bridge"


class DisplayVoice:
    def __init__(self, site):
        if site != "https://studio.test/":
            raise ValueError("The synthetic mic must run on the intercepted fixture origin.")
        self.python = Path(os.environ["LOCALAPPDATA"]) / "ZeusASR/venv/Scripts/python.exe"
        if not self.python.is_file():
            raise RuntimeError("Jupiter's offline speech runtime is unavailable.")
        self.render = run_path(str(BRIDGE / "local_speech.py"))["speak"]
        self.heard = None

    def dictate(self, route, body):
        assert body["service"] == "dictate" and body["account"] == "local"
        samples = base64.b64decode(body["query"], validate=True)
        assert 4800 <= len(samples) <= 96000
        result = subprocess.run(
            [self.python, "-I", "-B", BRIDGE / "recognize.py"], input=samples,
            capture_output=True, timeout=20, check=True, creationflags=subprocess.CREATE_NO_WINDOW,
        )
        self.heard = result.stdout.decode("utf-8").strip()
        route.fulfill(json={"text": self.heard})

    def say(self, page, phrase, *, editor=''):
        self.heard = None
        speech = self.render(json.dumps({"voice": "David", "text": phrase, "speed": 1}))
        if "audio" not in speech:
            raise RuntimeError("Windows desktop speech did not render the test phrase.")
        # Feed a real Web Audio track to quickVoice.record. No mic permissions,
        # physical input, provider calls, recording files or OS playback.
        page.evaluate("""async wav => {
            const ctx = new AudioContext({sampleRate: 16000});
            const source = ctx.createBufferSource();
            source.buffer = await ctx.decodeAudioData(Uint8Array.from(atob(wav), c=>c.charCodeAt(0)).buffer);
            const target = ctx.createMediaStreamDestination();
            source.connect(target);
            navigator.mediaDevices.getUserMedia = async constraints => {
                if (!constraints.audio || constraints.video) throw Error('Expected audio only');
                await ctx.resume();
                source.start(ctx.currentTime + 0.2);
                return target.stream;
            };
            window.endSyntheticInput = () => ctx.close();
        }""", speech["audio"])
        try:
            page.locator("#desktop-voice").click()
            page.wait_for_function("!desktopVoice.isAsking()", timeout=30000)
            assert self.heard, f"No transcript for synthetic phrase {phrase!r}"
            intended, heard = page.evaluate(
                """([phrases, editor]) => phrases.map(s=>StudioScreenIntent.parse(s) ||
                    (document.querySelector('.cp-surface.cp-board') &&
                     studioCampaignCommand(s,{active:true, project:true, board:true, editor})))""",
                [[phrase, self.heard], editor])
            assert intended and intended == heard, (phrase, self.heard, intended, heard)
            print("Voice matches text:", phrase, flush=True)
        finally:
            page.evaluate("window.endSyntheticInput()")
