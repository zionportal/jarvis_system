"""Real rendering, synthetic reports only. No device or credentials required."""
from pathlib import Path
from unittest.mock import patch
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'bridge'))
from review import viewer as v


class ReadOnly(unittest.TestCase):
    def test_no_capture_if_other_view_or_unavailable(self):
        for view in ['campaign', 'pending', 'offline', 'withheld']:
            with patch.object(v, 'display_labels', return_value=({'tv': view}, {})), \
                    patch.object(v, 'capture_tv') as capture:
                result = v.snapshot(None, capture=True)
                capture.assert_not_called()
                self.assertFalse(any('image' in row for row in result['rows'].values()))

    def test_refuse_unrelated_app_or_private_reply(self):
        with patch.object(v.tablet, 'screen_context', return_value={'views': {'tv': 'campaign'}}), \
                patch.object(v.roku, '_verify') as verify, patch.object(v.roku, '_developer') as developer:
            with self.assertRaises(ValueError):
                v.capture_tv()
            verify.assert_not_called()
            developer.assert_not_called()
        with patch.object(v.tablet, 'screen_context', side_effect=OSError()):
            self.assertEqual(v.display_labels(), ({}, {}))
        with patch.object(v.tablet, '_post', return_value=dict(
                version=1, observed=int(v.time.time()), samples={'tv': [0, 0, 1]}, title='untrusted')):
            with self.assertRaises(ValueError):
                v.tablet.review_context()

    def test_drop_replaced_sample_and_block_tv_in_tablet_mode(self):
        with patch.object(v, 'display_labels', side_effect=[
                ({'tv':'events-sample'}, {'tv':[0, 1, 1]}), ({'tv':'withheld'}, {})]), \
                patch.object(v, 'capture_tv', return_value=b'not for display'):
            result = v.snapshot(None, capture=True)
            self.assertNotIn('image', result['rows']['tv'])
        with patch.object(v.tablet, 'screen_context', return_value=dict(views=dict(
                tv='events-sample', laptop='events-focus', tablet='ready'))), \
                patch.object(v.tablet, 'review_context', return_value=dict(samples=dict(tv=[0, 0, 1]))), \
                patch.object(v, 'capture_tv') as capture:
            result = v.snapshot(None, capture=True, tablet_only=True)
            self.assertEqual(list(result['rows']), ['tablet'])
            capture.assert_not_called()

    def test_no_arbitrary_developer_operations(self):
        with patch.object(v.roku, '_lan', return_value=True), patch.object(v.roku, '_open') as access:
            for path, op, archive in [('/plugin_install','Screenshot',None),
                                      ('/plugin_inspect','Install',None),
                                      ('/plugin_inspect','Screenshot',b'file'),
                                      ('/pkgs/dev.jpg','Screenshot',None), ('/other',None,None)]:
                with self.assertRaises(v.roku.Hold):
                    v.roku._developer('fixture', '', path, archive, op)
            access.assert_not_called()

    def test_render_every_browser_design_and_prove_geometry(self):
        from playwright.sync_api import sync_playwright
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            ctx = browser.new_context(offline=True, viewport=dict(width=1580, height=944))
            page = ctx.new_page()
            page.set_content((v.HERE/'viewer.html').read_text('utf-8'))
            with patch.object(v, 'display_labels') as read, patch.object(v, 'capture_tv') as capture:
                for n in range(4):
                    state = v.snapshot(ctx, n)
                    v.present(page, state)
                    self.assertEqual(page.locator('main img').count(), 2)
                    self.assertTrue(page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
                    page.locator('#tablet .frame').click()
                    self.assertTrue(page.locator('dialog').is_visible())
                    page.keyboard.press('Escape')
                    self.assertEqual(state['rows']['laptop']['letter'], 'ABCD'[n])
                read.assert_not_called()
                capture.assert_not_called()
            _, rects = v.render(ctx, 'tablet', 0, True, 1280, 800)
            data = {'tablet': [2, 0, 1, 1280, 800, 8000, *rects]}
            with patch.object(v, 'display_labels', return_value=({'tablet':'events-sample'}, data)):
                report = v.snapshot(ctx, tablet_only=True)['rows']['tablet']
                self.assertEqual(report['source'], 'Measured replay')
                self.assertLessEqual(report['delta'], 2)
                data['tablet'][6] += 10
                self.assertGreater(v.snapshot(ctx, tablet_only=True)['rows']['tablet']['delta'], 2)
            browser.close()


if __name__ == '__main__':
    unittest.main()
