"""Synthetic campaign video reads: no real network, accounts or credentials."""
import hashlib
import hmac
import json
import os
from pathlib import Path
import sys
import time
import types
import unittest
from unittest import mock

os.environ.setdefault('LOCALAPPDATA', str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'bridge'))
sys.modules.setdefault('account_store', types.ModuleType('account_store'))
sys.modules.setdefault('cloud_storage', types.ModuleType('cloud_storage'))
import jupiter

IDS = ['abcdefghijk', 'ZYXWVUTSRQP', '12345678901']
CONFIG = {'workspace': {'email': 'owner@example.test', 'channel': 'channel_fixture'}}


def row(key, privacy='public', status='processed', **stats):
    return {'id': key, 'status': {'privacyStatus': privacy, 'uploadStatus': status},
            'snippet': {'title': 'Public\u202e video'}, 'statistics': stats}


class VideoTests(unittest.TestCase):
    def test_ticket_scope_and_replay(self):
        key = b'x' * 32
        def ticket(query, account='workspace'):
            payload = json.dumps(dict(service='campaign-videos', account=account, query=query,
                                      expires=time.time()+30))
            return {'payload': payload, 'signature': hmac.new(key, payload.encode(), hashlib.sha256).hexdigest()}
        for bad in ('', 'short', IDS[0]+','+IDS[0], ','.join([IDS[0]]*25), IDS[0]+';bad'):
            with self.assertRaises((ValueError, KeyError)):
                jupiter.authorize(ticket(bad), key)
        with self.assertRaises(ValueError):
            jupiter.authorize(ticket(IDS[0], 'creator'), key)
        signed=ticket(','.join(IDS))
        self.assertEqual(jupiter.authorize(signed,key), ('campaign-videos','workspace',','.join(IDS)))
        with self.assertRaises(ValueError):
            jupiter.authorize(signed,key)

    def test_public_only_fixed_fields_null_counts_and_channel_check(self):
        calls=[]
        def get(path, **params):
            calls.append((path,params))
            if path.endswith('/channels'):
                return {'items':[{'id':'channel_fixture'}]}
            self.assertTrue(path.endswith('/videos'))
            self.assertEqual(params['id'], ','.join(IDS))
            self.assertEqual(params['part'], 'snippet,statistics,status')
            self.assertEqual(params['fields'], 'items(id,snippet(title),statistics(viewCount,commentCount),status(privacyStatus,uploadStatus))')
            return {'items':[row(IDS[0],viewCount='0'), row(IDS[1],privacy='unlisted',viewCount='90'),
                             row(IDS[2],status='uploaded',viewCount='20')]}
        with mock.patch.object(jupiter,'google',return_value=get) as google:
            result=jupiter.campaign_videos('workspace',','.join(IDS),CONFIG)
            google.assert_called_once_with('workspace','youtube',CONFIG['workspace'])
        self.assertEqual(result,{'videos':[{'id':IDS[0], 'title':'Public video', 'views':0, 'responses':None},
                                           {'id':IDS[2], 'title':'Public video', 'views':20, 'responses':None}]})
        self.assertEqual(len(calls),2)
        with mock.patch.object(jupiter,'google',return_value=lambda *a,**k: {'items':[{'id':'other'}]}):
            with self.assertRaises(PermissionError):
                jupiter.campaign_videos('workspace',IDS[0],CONFIG)
        with self.assertRaises(PermissionError):
            jupiter.campaign_videos('creator',IDS[0],CONFIG)

    def test_private_unprocessed_or_removed_videos_are_excluded(self):
        for item in [row(IDS[0],privacy='private'),row(IDS[0],privacy='unlisted'),
                     *[row(IDS[0], status=s) for s in ['deleted','rejected','failed','unknown']]]:
            def get(path, **params):
                return {'items':[{'id':'channel_fixture'}]} if path.endswith('/channels') else {'items':[item]}
            with mock.patch.object(jupiter,'google',return_value=get):
                self.assertEqual(jupiter.campaign_videos('workspace', IDS[0], CONFIG), {'videos':[]})

    def test_malformed_counts_and_unrequested_ids_fail(self):
        for rows in ([row(IDS[0],viewCount='-1')], [row(IDS[0],viewCount='9007199254740992')],
                     [row('otherABC123',viewCount='1')], [row(IDS[0]),row(IDS[0])]):
            def get(path, **params):
                return {'items':[{'id':'channel_fixture'}]} if path.endswith('/channels') else {'items':rows}
            with mock.patch.object(jupiter,'google',return_value=get):
                result=jupiter.dispatch('campaign-videos','workspace',','.join(IDS),CONFIG)
                self.assertIn('error',result)
                self.assertNotIn('videos',result)


if __name__ == '__main__':
    unittest.main()
