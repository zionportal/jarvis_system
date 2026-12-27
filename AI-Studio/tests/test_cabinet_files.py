"""Synthetic unit tests; no provider, credentials, or network access."""
import json
import os
import datetime as dt
import tempfile
from unittest.mock import patch
from types import SimpleNamespace
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "bridge"))
import cabinet_files as cf

ROOT = "root_12345678"
SUB = "folder_123456"
FILE = "document_12345"


def row(key, name, mime, parent=ROOT, **extras):
    return dict(id=key, name=name, mimeType=mime, parents=[parent], trashed=False,
                ownedByMe=True, modifiedTime="2026-01-02T03:04:05Z", **extras)


def root_row():
    return dict(id=ROOT, name="Project", mimeType=cf.FOLDER, trashed=False,
                ownedByMe=True, capabilities={"canListChildren": True})


class CabinetFilesTests(unittest.TestCase):
    def adapter(self):
        stubs = {name: SimpleNamespace() for name in ("account_store", "cloud_storage", "google_consent", "local_speech")}
        stubs["google_consent"].Consent = SimpleNamespace
        with patch.dict(os.environ, LOCALAPPDATA="."), patch.dict(sys.modules, stubs):
            import jupiter
            return jupiter

    def test_listing_allowlist_and_recency(self):
        api = self.adapter()
        now = dt.datetime.now(dt.timezone.utc)
        checked = now.isoformat()
        stale = (now - dt.timedelta(hours=48)).isoformat()
        row = dict(source="upwork", title="Research brief", observed=checked, private="not sent",
                   next_action="verify live listing and bid terms",
                   source_ref="https://www.upwork.com/freelance-jobs/apply/Example_~123456789000/")
        junk = [dict(row, source="internal"), dict(row, title="mail@example.org"), dict(row, title="<tag>"),
                dict(row, observed=stale), dict(row, observed=None), dict(row, next_action="review outcome"),
                dict(row, source_ref=row["source_ref"]+"?private=1"), dict(row, title=None)]
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "report.json"
            path.write_text(json.dumps(dict(checked=checked, agenda=junk)), encoding="utf-8")
            self.assertEqual(api.opportunity_leads(path, now)["rows"], [])
            path.write_text(json.dumps(dict(checked=checked, agenda=junk+[row, row])), encoding="utf-8")
            result = api.opportunity_leads(path, now)
            self.assertEqual(result["rows"], [dict(at=int(now.timestamp()), title=row["title"], url=row["source_ref"])])
            with self.assertRaises(ValueError):
                api.opportunity_leads(path, now+dt.timedelta(days=1))

    def test_only_owned_direct_branches_while_reading(self):
        jupiter = self.adapter()
        config = {"stacks": {"cabinetRoots": [ROOT]}}
        request = lambda: jupiter.cabinet_index("local", ROOT + "/" + SUB, config)
        valid = row(SUB, "Branch", cf.FOLDER)
        with patch.object(jupiter, "google") as google, patch.object(cf, "scan", return_value="ok") as scan:
            get = google.return_value
            for invalid in (dict(valid, parents=[FILE]), dict(valid, trashed=True), dict(valid, ownedByMe=False)):
                get.side_effect = [root_row(), invalid]
                with self.assertRaises(PermissionError):
                    request()
            scan.assert_not_called()
            get.side_effect = [root_row(), valid, root_row(), dict(valid, parents=[FILE])]
            with self.assertRaises(PermissionError):
                request()
            get.side_effect = [root_row(), valid, root_row(), valid]
            self.assertEqual(request(), "ok")
            scan.assert_called_with(get, SUB)
            with self.assertRaises(PermissionError):
                jupiter.cabinet_index("local", SUB, config)
            with self.assertRaises(ValueError):
                jupiter.cabinet_index("local", ROOT + "/" + SUB + "/" + FILE, config)

    def test_validation_and_root_permissions(self):
        for value in (None, "short", "x" * 129, "../root_12345678", "root_12345678'", "root_12345678\n"):
            self.assertFalse(cf.valid_root(value))
            with self.assertRaises(ValueError):
                cf.scan(lambda *a, **k: self.fail("unexpected request"), value)
        for field, value in (("id", "other_123456"), ("mimeType", "text/plain"),
                             ("trashed", True), ("ownedByMe", False), ("capabilities", {})):
            root = root_row()
            root[field] = value
            with self.assertRaises(ValueError):
                cf.scan(lambda *a, **k: root, ROOT)

    def test_nested_paginated_and_metadata_only(self):
        calls = []
        def get(path, **params):
            calls.append((path, params))
            if path.endswith('/' + ROOT):
                return root_row()
            self.assertEqual(path, cf.BASE)
            self.assertNotIn('alt', params)
            self.assertNotIn('webContentLink', params['fields'])
            if "'" + SUB + "' in parents" in params['q']:
                return {'files': [row(FILE, 'Doc\u202eument', 'text/plain', SUB)]}
            if params.get('pageToken'):
                return {'files': [row('another_12345', 'Other', 'text/plain')]}
            return {'files': [row(SUB, 'Folder', cf.FOLDER)], 'nextPageToken': 'page2'}
        result = cf.scan(get, ROOT)
        self.assertEqual(result['folders'], [[ROOT, 'Project', -1], [SUB, 'Folder', 0]])
        self.assertEqual(result['files'], [['another_12345', 'Other', 0, 1767323045, 0],
                                          [FILE, 'Document', 0, 1767323045, 1]])
        self.assertEqual(result['types'], ['text/plain'])
        self.assertFalse(result['partial'])
        self.assertEqual(len(calls), 5)
        self.assertIn("mimeType =", calls[-1][1]["q"])

        def moved(path, **params):
            if "mimeType =" in params.get("q", ""):
                return {"files": [{"id": SUB, "parents": ["different_folder"], "ownedByMe": True}]}
            return get(path, **params)
        with self.assertRaises(ValueError):
            cf.scan(moved, ROOT)

    def test_untrusted_rows_and_duplicates(self):
        bad = [row(FILE, 'Valid', 'text/plain'), row(FILE, 'Duplicate', 'text/plain'),
               row('shortcut_12345', 'Shortcut', cf.SHORTCUT),
               {**row('foreign_123456', 'Foreign', 'text/plain'), 'ownedByMe': False},
               {**row('trashed_123456', 'Trash', 'text/plain'), 'trashed': True},
               {**row('wrongpar_12345', 'Wrong', 'text/plain'), 'parents': ['outside_12345']},
               {**row('badtime_123456', 'Bad', 'text/plain'), 'modifiedTime': 'invalid'},
               {'id': 'bad'}, None]
        result = cf.scan(lambda path, **kw: root_row() if path.endswith('/' + ROOT) else {'files': bad}, ROOT)
        self.assertTrue(result['partial'])
        self.assertEqual([x[0] for x in result['files']], [FILE])
        self.assertEqual(len(result['folders']), 1)

    def test_size_and_reference_limits(self):
        rows = [row('item_' + str(i).zfill(10), '漢' * 180, 'application/type-' + str(i)) for i in range(400)]
        result = cf.scan(lambda path, **kw: root_row() if path.endswith('/' + ROOT) else {'files': rows}, ROOT)
        self.assertTrue(result['partial'])
        self.assertLessEqual(len(json.dumps(result, ensure_ascii=False).encode('utf-8')), 46000)
        self.assertLessEqual(len(result['files']), cf.MAX_FILES)
        for _, _, kind, _, parent in result['files']:
            self.assertLess(kind, len(result['types']))
            self.assertLess(parent, len(result['folders']))

    def test_limits_and_incomplete(self):
        children = [row('folder_' + str(i).zfill(10), str(i), cf.FOLDER) for i in range(cf.MAX_FOLDERS + 1)]
        def get(path, **kw):
            if path.endswith('/' + ROOT):
                return root_row()
            if "mimeType =" in kw['q']:
                return {'files': children}
            if "'" + ROOT + "' in parents" in kw['q']:
                return {'files': children, 'incompleteSearch': True}
            return {'files': []}
        result = cf.scan(get, ROOT)
        self.assertEqual(len(result['folders']), cf.MAX_FOLDERS)
        self.assertTrue(result['partial'])
        with self.assertRaises(ValueError):
            cf.scan(lambda path, **kw: root_row() if path.endswith('/' + ROOT) else {'files': [], 'nextPageToken': 'same'}, ROOT)
        with self.assertRaises(RuntimeError):
            cf.scan(lambda path, **kw: root_row() if path.endswith('/' + ROOT) else (_ for _ in ()).throw(RuntimeError('offline')), ROOT)


if __name__ == '__main__':
    unittest.main()
