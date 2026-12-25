"""Transport limits for owner speech. Only synthetic audio and an ephemeral test key."""
import base64
import json
import os
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "bridge"))
import relay


class SpeechFrames(unittest.TestCase):
    def test_encrypted_frames_fit_and_reassemble(self):
        key = os.urandom(32)
        for size in (64044, 90000, 90001, 164364, 480044):
            with self.subTest(size=size):
                payload = {"audio": base64.b64encode(os.urandom(size)).decode("ascii")}
                frames = list(relay.response_frames("speech", payload))
                text = ""
                for frame in frames:
                    box = relay.seal(key, "reply", {"id": "x" * 36, **frame})
                    wire = json.dumps({"topic": "realtime:" + "y" * 64, "event": "broadcast",
                                       "payload": {"type": "broadcast", "event": "reply",
                                                   "payload": {"box": box}}, "ref": None, "join_ref": "1"})
                    self.assertLess(len(wire), 176128)
                    reply = relay.unseal(key, "reply", box)
                    self.assertEqual(reply["id"], "x" * 36)
                    if "result" in reply:
                        self.assertEqual(len(frames), 1)
                        text = reply["result"]["audio"]
                    else:
                        self.assertEqual(reply["offset"], len(text))
                        self.assertEqual(reply["length"], len(payload["audio"]))
                        text += reply["audioPart"]
                self.assertTrue(text == payload["audio"])

    def test_other_results_and_oversized_output(self):
        for service, result in (("speech", {"split": True}), ("speech", {"error": "offline"}),
                                ("dictate", {"text": "Open library"}), ("calendar", {"items": []})):
            self.assertEqual(list(relay.response_frames(service, result)), [{"result": result}])
        with self.assertRaises(ValueError):
            list(relay.response_frames("speech", {"audio": "X" * 640064}))


if __name__ == "__main__":
    unittest.main()
