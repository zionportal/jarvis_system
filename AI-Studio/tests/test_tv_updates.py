"""Local, simulated TV release checks. No device traffic or account data."""
import hashlib
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "bridge"))
import roku_updates as ru
import roku_package
from screen_pair import Invitations

HISENSE_HOME = ('<active-app><app id="562859" type="home" version="1.2.3">'
                'Roku Dynamic Menu</app></active-app>')


def installer(checksum="032993e0b0da51136f3b97a10bbd641d"):
    data = {"packages": [{"fileType": "zip", "appType": "channel", "md5": checksum}]}
    return ("""Development Application Installer
      const info=JSON.parse('""" + json.dumps(data) + """');
      const action = hasChannel ? "Replace" : "Install";
      bind("plugin_install", "archive", "mysubmit");""").encode()


class TestTVUpdates(unittest.TestCase):
    def setUp(self):
        self.folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.profile = self.folder / ru.PROFILE
        self.profile.write_bytes(b"fixture-sealed")
        self.data = b"fixture-channel"
        self.package = self.folder / ru.PACKAGE
        self.package.write_bytes(self.data)
        self.seconds = 0
        self.room = Invitations(clock=lambda: self.seconds)
        self.slot = "1.0.3"
        self.title = "AVA Display"
        self.active = '<active-app><app id="Roku" type="menu">Roku</app></active-app>'
        self.media = '<player state="close"/>'
        self.posts = []
        self.query = self.enterContext(patch.object(ru, "_query", side_effect=self.read))
        self.enterContext(patch.object(ru, "_open", side_effect=AssertionError("network forbidden")))
        self.enterContext(patch.object(ru, "_installer", side_effect=self.install))
        self.enterContext(patch.object(ru, "_verify"))
        self.enterContext(patch.object(roku_package, "release_version", return_value=(1, 0, 5)))
        self.public = self.enterContext(patch.object(roku_package, "published_package", return_value=self.data))
        self.agent = self.create()

    def create(self):
        def unseal(data, *, decrypt):
            self.assertTrue(decrypt)
            self.assertEqual(data, b"fixture-sealed")
            return json.dumps(["fake", "fake", "private-fixture"])
        return ru.Updater(self.folder, unseal, self.room, clock=lambda: self.seconds)

    def read(self, host, name):
        if name == "apps":
            return ET.fromstring(f'<apps><app id="dev" version="{self.slot}">{self.title}</app></apps>')
        if name == "active-app":
            return ET.fromstring(self.active)
        if name == "media-player":
            return ET.fromstring(self.media)
        raise AssertionError(name)

    def install(self, host, secret, archive=None, *, action=None):
        if archive is None:
            return installer(ru._reported_zip(self.data)) if self.slot == "1.0.5" else installer()
        self.assertEqual(action, "Replace")
        self.assertEqual(archive, self.data)
        self.assertFalse(self.room.tv_idle())
        self.assertEqual(self.invite(), "busy")
        self.posts.append(True)
        self.slot = "1.0.5"
        return b"Reply alone is not proof"

    def invite(self):
        args = dict(zone="tv", op="start", code="0"*8, host="f"*32)
        return self.room.handle(json.dumps(args), "https://studio.test")["state"]

    def cycle(self):
        for _ in range(5):
            result = self.agent._check()
            self.seconds += 30
        return result

    def status(self):
        return json.loads((self.folder / ru.STATUS).read_bytes())

    def test_verified_install_after_two_minutes_only_once(self):
        self.assertEqual(self.cycle(), "installed")
        self.assertEqual(len(self.posts), 1)
        self.assertEqual(self.status()["release"], hashlib.sha256(self.data).hexdigest())
        self.assertNotIn("private-fixture", json.dumps(self.status()))
        self.assertTrue(self.room.tv_idle())
        self.create()._check()
        self.assertEqual(len(self.posts), 1)
        self.assertEqual(self.invite(), "ok")

    def test_hisense_dynamic_home_updates_once_after_two_minutes(self):
        self.active = HISENSE_HOME
        self.media = '<player state="close"/>'
        for self.seconds in (0, 30, 60, 90, 119):
            self.assertEqual(self.agent._check(), "checking-idle")
            self.assertFalse(self.posts)
        self.public.assert_not_called()
        self.active = HISENSE_HOME.replace('version="1.2.3"', 'version="9.8.7"')
        self.seconds = 120
        self.assertEqual(self.agent._check(), "installed")
        self.assertEqual(self.create()._check(), "installed")
        self.assertEqual(len(self.posts), 1)
        self.public.assert_called_once()

    def test_hisense_dynamic_home_rejects_ambiguous_or_busy_tv(self):
        for active, state in [
            (HISENSE_HOME.replace('id="562859"', 'id="562858"'), "close"),
            (HISENSE_HOME.replace('type="home"', 'type="menu"'), "close"),
            (HISENSE_HOME.replace("Roku Dynamic Menu", "Roku Dynamic Menu Plus"), "close"),
            (HISENSE_HOME.replace("</active-app>", "<screensaver/></active-app>"), "close"),
            (HISENSE_HOME, "pause"),
            (HISENSE_HOME, "paused"),
        ]:
            with self.subTest(active=active, state=state):
                self.active, self.media = active, f'<player state="{state}"/>'
                self.assertEqual(self.cycle(), "waiting-for-home")
                self.assertFalse(self.posts)
        self.public.assert_not_called()

    def test_stale_or_replaced_slot_is_untouched(self):
        for title, version, status in [("Other", "1.0.3", "preserve-developer-slot"),
                                       ("AVA Display", "?", "unknown-installed-version"),
                                       ("AVA Display", "1.0.006", "newer-on-tv")]:
            self.title, self.slot = title, version
            self.assertEqual(self.agent._check(), status)
        self.assertFalse(self.posts)

    def test_no_approval_or_no_login_is_dormant(self):
        self.profile.unlink()
        self.agent.maintain()
        self.profile.write_bytes(b"fixture-sealed")
        self.package.unlink()
        self.seconds += 50
        self.agent.maintain()
        self.assertIsNone(self.agent.worker)
        self.query.assert_not_called()

    def test_playing_input_screensaver_ambiguous_never_interrupt(self):
        self.media = '<player state="pause"/>'
        self.assertEqual(self.cycle(), "waiting-for-home")
        self.media = '<player state="play"/>'
        self.assertEqual(self.cycle(), "waiting-for-home")
        self.media = '<player state="close"/>'
        for screen in ["", '<app id="dev"/>', '<app id="tvinput.hdmi1"/>',
                       '<app id="Roku" type="menu"/><screensaver/>']:
            self.active = "<active-app>" + screen + "</active-app>"
            self.assertEqual(self.cycle(), "waiting-for-home")
        self.assertFalse(self.posts)
        self.public.assert_not_called()

    def test_continuous_idle_and_session_guards(self):
        self.agent._check()
        self.seconds += 120
        self.assertEqual(self.agent._check(), "checking-idle")
        self.room.hints["tv"] = 1000
        self.assertEqual(self.cycle(), "waiting-for-home")
        self.room.hints.clear()
        self.assertEqual(self.invite(), "ok")
        self.assertEqual(self.cycle(), "waiting-for-home")
        self.room.rows.clear()
        self.assertFalse(self.posts)
        self.assertEqual(self.cycle(), "installed")

    def test_invitation_racing_the_upload_blocks_it(self):
        def start():
            self.invite()
            return self.data
        self.public.side_effect = start
        self.assertEqual(self.cycle(), "waiting-for-home")
        self.assertFalse(self.posts)

    def test_different_live_or_installed_bytes_stop_the_upgrade(self):
        self.public.return_value = b"rolled back"
        self.assertEqual(self.cycle(), "release-mismatch")
        self.public.return_value = self.data
        with patch.object(ru, "_installer", return_value=installer("f"*32)) as api:
            self.assertEqual(self.cycle(), "preserve-developer-slot")
            api.assert_called_once()
        self.assertFalse(self.posts)

    def test_denied_check_and_newer_slot_during_preflight_stop_the_upgrade(self):
        self.query.side_effect = ru.Hold("tv-check-denied")
        self.assertEqual(self.cycle(), "tv-check-denied")
        self.query.side_effect = self.read
        def change():
            self.slot = "1.1.0"
            return self.data
        self.public.side_effect = change
        self.assertEqual(self.cycle(), "preflight-changed")
        self.assertFalse(self.posts)

    def test_other_application_taking_slot_during_preflight(self):
        def replace():
            self.title = "Another channel"
            return self.data
        self.public.side_effect = replace
        self.assertEqual(self.cycle(), "preserve-developer-slot")
        self.assertFalse(self.posts)

    def test_uncertain_receipt_only_reconciles_after_restart(self):
        with patch.object(ru, "_installer", side_effect=[installer(), TimeoutError(),
                                                       installer(ru._reported_zip(self.data))]) as api:
            self.assertEqual(self.cycle(), "verifying")
            self.assertTrue(self.room.tv_idle())
            self.assertEqual(self.status()["state"], "verifying")
            self.agent = self.create()
            self.assertEqual(self.cycle(), "verifying")
            self.package.write_bytes(b"previous")
            with patch.object(roku_package, "release_version", return_value=(1, 0, 3)):
                self.assertEqual(self.agent._check(), "verifying")
                self.assertEqual(self.status()["state"], "verifying")
            self.package.write_bytes(self.data)
            self.slot = "1.0.5"
            self.assertEqual(self.agent._check(), "installed")
            self.assertEqual(api.call_count, 3)

    def test_duplicate_version_does_not_certify_different_zip(self):
        self.slot = "1.0.5"
        with patch.object(ru, "_installer", return_value=installer("d"*32)):
            self.assertEqual(self.agent._check(), "check-installed-package")
        self.assertFalse(self.posts)

    def test_wrong_readback_after_install_keeps_receipt(self):
        def bad_readback(host, secret, archive=None, *, action=None):
            if archive is None and self.slot == "1.0.5":
                return installer("d"*32)
            return self.install(host, secret, archive, action=action)
        with patch.object(ru, "_installer", side_effect=bad_readback):
            self.assertEqual(self.cycle(), "verifying")
            self.assertEqual(self.create()._check(), "verifying")
        self.assertEqual(len(self.posts), 1)
        self.assertEqual(self.status()["state"], "verifying")

    def test_200_without_version_change_is_not_success(self):
        with patch.object(ru, "_installer", side_effect=[installer(), b"OK"]):
            self.assertEqual(self.cycle(), "verifying")
        self.assertEqual(self.status()["state"], "verifying")


if __name__ == "__main__":
    unittest.main()
