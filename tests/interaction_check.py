"""New instrument interactions, exercised against the actual offline artifact."""
import json
import os
import unittest
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]

class InstrumentInteractions(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pw = sync_playwright().start()
        options = {'headless': True}
        if os.environ.get('ROTOR_BROWSER'):
            options['executable_path'] = os.environ['ROTOR_BROWSER']
        cls.browser = cls.pw.chromium.launch(**options)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()

    def setUp(self):
        self.ctx = self.browser.new_context(viewport={'width': 1440, 'height': 1060}, offline=True)
        self.page = self.ctx.new_page()
        self.errors, self.requests = [], []
        self.page.on('pageerror', lambda exc: self.errors.append(str(exc)))
        self.page.on('request', lambda req: self.requests.append(req.url) if req.url.startswith(('http:', 'https:')) else None)
        self.page.goto((ROOT / 'index.html').as_uri())
        self.page.locator('#record-id').wait_for()

    def tearDown(self):
        self.assertEqual(self.errors, [])
        self.assertEqual(self.requests, [])
        self.ctx.close()

    def test_selection_motion_settles_after_rapid_changes_and_reduces_live(self):
        page = self.page
        indicator = page.locator('#stages .segment-indicator')
        self.assertTrue(indicator.is_visible(), 'missing animated selection background')
        self.assertEqual(page.evaluate('typeof anime.animate'), 'function')
        for stage in ['0', '1', '2', '0', '2']:
            page.locator(f'[data-stage="{stage}"]').click(force=True)
        page.wait_for_timeout(800)
        self.assertEqual(page.locator('#record-id').inner_text(), 'I-3-2')
        target = page.locator('[data-stage="2"]').bounding_box()
        actual = indicator.bounding_box()
        self.assertAlmostEqual(actual['x'], target['x'], delta=1)
        self.assertAlmostEqual(actual['width'], target['width'], delta=1)
        page.emulate_media(reduced_motion='reduce')
        page.wait_for_timeout(80)
        self.assertEqual(page.locator('html').get_attribute('data-motion'), 'reduced')
        page.locator('[data-stage="0"]').click()
        self.assertEqual(page.locator('#record-id').inner_text(), 'H-3-0')
        self.assertEqual(page.locator('#plot').evaluate('(el) => getComputedStyle(el).clipPath'), 'none')
        page.emulate_media(reduced_motion='no-preference')
        page.wait_for_timeout(80)
        self.assertEqual(page.locator('html').get_attribute('data-motion'), 'full')

    def test_benchmark_compares_actual_scores_on_a_zero_based_axis(self):
        page = self.page
        page.locator('#nav-bench').click()
        bars = page.locator('#accuracy-chart rect[data-model]')
        self.assertEqual(bars.count(), 2, 'missing model comparison chart')
        bench = json.loads((ROOT / 'data' / 'benchmark.json').read_text())
        for model, expected in [('features', bench['metrics']['balancedAccuracy']), ('rms', bench['baseline']['balancedAccuracy'])]:
            bar = page.locator(f'#accuracy-chart rect[data-model="{model}"]')
            self.assertAlmostEqual(float(bar.get_attribute('data-value')), expected)
            self.assertAlmostEqual(float(bar.get_attribute('width')), expected * 177, places=6)
            self.assertEqual(float(bar.get_attribute('x')), 82)
        self.assertIn('0%', page.locator('#accuracy-chart').text_content())
        self.assertIn('100%', page.locator('#accuracy-chart').text_content())

    def test_command_controls_keep_their_visible_names(self):
        page = self.page
        for selector in ['#command-open', '#command-close']:
            if selector == '#command-close':
                page.keyboard.press('Control+k')
            control = page.locator(selector)
            visible = ' '.join(control.text_content().lower().split())
            accessible = ' '.join((control.get_attribute('aria-label') or '').lower().split())
            self.assertIn(visible, accessible, selector + ' must retain its visible label for voice control')

    def test_command_search_works_by_keyboard_without_hijacking_inputs(self):
        page = self.page
        page.keyboard.press('Control+k')
        self.assertTrue(page.locator('#command-dialog').count(), 'missing specimen command palette')
        page.locator('#command-dialog').wait_for(state='visible')
        page.locator('#command-query').fill('08')
        self.assertEqual(page.locator('#command-results button').count(), 1)
        page.keyboard.press('Enter')
        page.locator('#command-dialog').wait_for(state='hidden')
        self.assertEqual(page.locator('#record-id').inner_text(), 'O-8-1')
        page.locator('#work-title').focus()
        page.keyboard.press('2')
        page.locator('#bench-view').wait_for(state='visible')
        page.keyboard.press('Control+k')
        page.locator('#command-query').fill('no such bearing')
        self.assertEqual(page.locator('#command-results button').count(), 0)
        self.assertTrue(page.locator('#command-empty').is_visible())
        page.keyboard.press('Escape')
        page.keyboard.press('1')
        page.locator('#work-view').wait_for(state='visible')
        page.locator('#import-open').click()
        page.locator('#rate').fill('12000')
        self.assertTrue(page.locator('#import-dialog').is_visible())
        self.assertTrue(page.locator('#work-view').is_visible())

    def test_touch_tap_reveals_and_updates_the_probe(self):
        context = self.browser.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True, offline=True, reduced_motion='reduce')
        page = context.new_page()
        page.on('pageerror', lambda exc: self.errors.append(str(exc)))
        page.on('request', lambda req: self.requests.append(req.url) if req.url.startswith(('http:', 'https:')) else None)
        try:
            page.goto((ROOT / 'index.html').as_uri())
            plot = page.locator('#plot')
            box = plot.bounding_box()
            plot.tap(position={'x':box['width']*.4,'y':box['height']*.5})
            page.wait_for_timeout(100)
            probe = page.locator('#plot-tooltip')
            self.assertTrue(probe.is_visible(), 'a touch tap must reveal a measured sample')
            self.assertEqual(probe.get_attribute('data-domain'), 'time')
            before = int(probe.get_attribute('data-sample-index'))
            plot.tap(position={'x':box['width']*.7,'y':box['height']*.5})
            self.assertGreater(int(probe.get_attribute('data-sample-index')), before)
            plot.dispatch_event('pointercancel', {'pointerType':'touch'})
            self.assertTrue(probe.is_hidden(), 'scroll cancellation must clear the touch probe')
            page.locator('#freq-mode').tap()
            plot.tap(position={'x':box['width']*.6,'y':box['height']*.5})
            page.wait_for_timeout(100)
            self.assertTrue(probe.is_visible())
            self.assertEqual(probe.get_attribute('data-domain'), 'freq')
            page.locator('#bearing').focus()
            self.assertTrue(probe.is_hidden(), 'leaving the plot must clear the probe')
        finally:
            context.close()

    def test_probe_reports_the_real_sample_in_both_domains(self):
        page = self.page
        plot = page.locator('#plot')
        box = plot.bounding_box()
        plot.hover(position={'x': box['width'] * .45, 'y': box['height'] * .5})
        probe = page.locator('#plot-tooltip')
        self.assertTrue(probe.count(), 'missing interactive signal probe')
        probe.wait_for(state='visible')
        measured = page.evaluate('''() => {
            const el = document.getElementById('plot-tooltip');
            const i = Number(el.dataset.sampleIndex);
            const {records} = JSON.parse(document.getElementById('payload').textContent);
            const recId = document.getElementById('record-id').textContent;
            const rec = records.find(r => r.id === recId);
            const b = Uint8Array.from(atob(rec.data), c => c.charCodeAt(0));
            const data = new DataView(b.buffer);
            let mean = 0; for(let j=0;j<rec.sampleCount;j++) mean += data.getFloat32(4*j,true)/rec.sampleCount;
            return {value:Number(el.dataset.value), expected:data.getFloat32(4*i,true)-mean,
                    x:Number(el.dataset.x), expectedX:i*1000/rec.rate};
        }''')
        self.assertAlmostEqual(measured['value'], measured['expected'], places=8)
        self.assertAlmostEqual(measured['x'], measured['expectedX'], places=8)
        plot.focus()
        before = int(probe.get_attribute('data-sample-index'))
        page.keyboard.press('ArrowRight')
        self.assertGreater(int(probe.get_attribute('data-sample-index')), before)
        page.keyboard.press('Escape')
        probe.wait_for(state='hidden')
        page.locator('#freq-mode').click()
        plot.hover(position={'x': box['width'] * .65, 'y': box['height'] * .5})
        probe.wait_for(state='visible')
        self.assertEqual(probe.get_attribute('data-domain'), 'freq')
        self.assertIn('Hz', probe.inner_text())
        self.assertIn('dB', probe.inner_text())

if __name__ == '__main__':
    unittest.main()
