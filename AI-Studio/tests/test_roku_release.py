"""Offline staging checks. Fake the public site and the entire Windows profile."""
import contextlib
import importlib.util
import io
import os
from pathlib import Path
from types import SimpleNamespace
import tempfile
import unittest
from unittest.mock import patch
from zipfile import BadZipFile

spec = importlib.util.spec_from_file_location('roku_build', Path(__file__).resolve().parents[1] / 'roku/build.py')
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)


class Release(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        home = Path(temp.name).resolve()
        self.local = home / 'AppData' / 'Local'
        self.folder = self.local / 'AI-Studio'
        self.folder.mkdir(parents=True)
        self.target = self.folder / 'roku-approved.zip'
        self.pending = self.folder / 'roku-approved.zip.tmp'
        self.root = home / 'source' / 'roku'
        for name in build.FILES:
            path = self.root / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(b'fixture\r\n')
        stack = contextlib.ExitStack()
        self.addCleanup(stack.close)
        self.https = stack.enter_context(patch.object(build.roku_package, 'HTTPSConnection', autospec=True))
        stack.enter_context(patch.object(build, 'ROOT', self.root))
        stack.enter_context(patch.object(Path, 'home', return_value=home))
        stack.enter_context(patch.dict(os.environ, LOCALAPPDATA=str(self.local)))
        self.client = self.https.return_value
        self.reply = self.client.getresponse.return_value
        self.reply.status = 200
        self.reply.length = None
        self.archive = self.fixture(11)
        self.reply.read.return_value = self.archive

    def fixture(self, revision, title='AVA Display'):
        manifest = f'title={title}\nmajor_version=1\nminor_version=0\nbuild_version={revision}\n'
        (self.root / 'manifest').write_bytes(manifest.encode('ascii'))
        return build.package()

    def test_default_build_offline_and_deterministic(self):
        with contextlib.redirect_stdout(io.StringIO()):
            build.main([])
        self.assertEqual((self.root.parent / 'ava-roku.zip').read_bytes(), self.archive)
        self.https.assert_not_called()
        self.assertFalse(self.target.exists())

    def test_upgrade_from_original_channel_and_binary_artwork(self):
        art = b'\xff\xd8\r\n\x00\xff\xd9'
        (self.root / 'images/campaign.jpg').write_bytes(art)
        with patch.object(build, 'FILES', build.roku_package.LEGACY_FILES):
            self.target.write_bytes(self.fixture(7))
            with self.assertRaises(ValueError):
                build.release_version(self.fixture(8))
        with self.assertRaises(ValueError):
            build.release_version(self.fixture(7))
        with patch.object(build, 'FILES', build.roku_package.CAMPAIGN_FILES):
            data = self.fixture(8)
            with build.ZipFile(io.BytesIO(data)) as archive:
                self.assertEqual(archive.read('images/campaign.jpg'), art)
            self.reply.read.return_value = data
            self.assertEqual(build.stage_update(), ((1, 0, 8), True))
            with self.assertRaises(ValueError):
                build.release_version(self.fixture(11))
        with self.assertRaises(ValueError):
            build.release_version(self.fixture(10))
        self.assertEqual(self.target.read_bytes(), data)

    def test_fixed_public_request_and_idempotent_stage(self):
        with contextlib.redirect_stdout(io.StringIO()):
            build.main(['--stage-update'])
        self.https.assert_called_once_with('jupiter-voice-studio.vercel.app', timeout=20)
        self.client.request.assert_called_once_with('GET', '/ava-roku.zip', headers={'Cache-Control': 'no-cache'})
        self.reply.read.assert_called_once_with(1024 * 1024 + 1)
        self.client.close.assert_called_once()
        self.assertEqual(self.target.read_bytes(), self.archive)
        self.assertFalse((self.root.parent / 'ava-roku.zip').exists())
        with patch.object(build.os, 'replace') as replace:
            self.assertEqual(build.stage_update(), ((1, 0, 11), False))
            replace.assert_not_called()
        self.assertEqual(list(self.folder.iterdir()), [self.target])

    def test_redirect_error_oversize_and_disagreement_preserve_previous(self):
        with patch.object(build, 'FILES', build.roku_package.CAMPAIGN_FILES):
            previous = self.fixture(10)
        self.target.write_bytes(previous)
        self.fixture(11)
        for status, length, data in [(302, None, self.archive), (403, None, self.archive),
                                     (200, build.MAX_PACKAGE + 1, self.archive),
                                     (200, len(self.archive) + 1, self.archive),
                                     (200, None, b'x' * (build.MAX_PACKAGE + 1)),
                                     (200, 0, b''), (200, None, previous), (200, None, self.archive + b'x')]:
            with self.subTest(status=status, length=length, size=len(data)):
                self.reply.status, self.reply.length, self.reply.read.return_value = status, length, data
                self.reply.read.reset_mock()
                with self.assertRaises(ValueError):
                    build.stage_update()
                if status != 200 or (length is not None and length > build.MAX_PACKAGE):
                    self.reply.read.assert_not_called()
                self.assertEqual(self.target.read_bytes(), previous)
                self.assertFalse(self.pending.exists())

    def test_network_failure_does_not_stage(self):
        self.client.getresponse.side_effect = TimeoutError()
        with self.assertRaises(TimeoutError):
            build.stage_update()
        self.client.close.assert_called_once()
        self.assertFalse(self.target.exists())

    def test_invalid_local_release_stops_before_download(self):
        for revision, title in [(10, 'Another app'), ('bad', 'AVA Display'), ('10\nbuild_version=9', 'AVA Display')]:
            self.fixture(revision, title)
            with self.assertRaises(ValueError):
                build.stage_update()
        with patch.object(build, 'package', return_value=b'x' * (build.MAX_PACKAGE + 1)):
            with self.assertRaises(ValueError):
                build.stage_update()
        self.fixture(11)
        (self.root / 'source/main.brs').write_bytes(b'')
        with self.assertRaises(ValueError):
            build.stage_update()
        self.https.assert_not_called()

    def test_no_downgrade_or_reuse_of_version_or_unrecognized_file(self):
        for old in (self.fixture(12), self.fixture(11) + b'x', self.fixture(11, 'Other'), b'broken'):
            self.fixture(11)
            self.target.write_bytes(old)
            with self.assertRaises((ValueError, BadZipFile)):
                build.stage_update()
            self.assertEqual(self.target.read_bytes(), old)
            self.assertFalse(self.pending.exists())

    def test_atomic_upgrade_and_competing_build(self):
        with patch.object(build, 'FILES', build.roku_package.CAMPAIGN_FILES):
            old = self.fixture(10)
        self.target.write_bytes(old)
        self.fixture(11)
        self.pending.write_bytes(b'other job')
        with self.assertRaises(FileExistsError):
            build.stage_update()
        self.assertEqual(self.pending.read_bytes(), b'other job')
        self.pending.unlink()

        def interrupted(source, target):
            self.assertEqual(source.read_bytes(), self.archive)
            self.assertEqual(target.read_bytes(), old)
            raise OSError('interrupted')

        with patch.object(build.os, 'replace', side_effect=interrupted):
            with self.assertRaisesRegex(OSError, 'interrupted'):
                build.stage_update()
        self.assertFalse(self.pending.exists())
        self.assertEqual(self.target.read_bytes(), old)
        self.assertEqual(build.stage_update(), ((1, 0, 11), True))
        self.assertEqual(self.target.read_bytes(), self.archive)

    def test_unexpected_profile_or_redirected_folder(self):
        for path in ('', 'relative', str(self.root), str(self.local / '..' / 'Local')):
            with patch.dict(os.environ, LOCALAPPDATA=path), self.assertRaises(ValueError):
                build.stage_update()
        original = Path.lstat

        def redirected(path):
            if path == self.folder:
                return SimpleNamespace(st_mode=original(path).st_mode,
                                       st_file_attributes=build.stat.FILE_ATTRIBUTE_REPARSE_POINT)
            return original(path)

        with patch.object(Path, 'lstat', redirected), self.assertRaises(ValueError):
            build.stage_update()
        self.target.mkdir()
        with self.assertRaises(ValueError):
            build.stage_update()
        self.https.assert_not_called()


if __name__ == '__main__':
    unittest.main()
