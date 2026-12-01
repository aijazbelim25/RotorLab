"""Offline smoke test (optional: pip install playwright; playwright install chromium)."""
import os, json, tempfile, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]

def main():
    site=ROOT/'index.html'
    assert site.is_file(), 'missing offline workbench entry point'
    with sync_playwright() as pw:
        options={'headless':True}
        if os.environ.get('ROTOR_BROWSER'): options['executable_path']=os.environ['ROTOR_BROWSER']
        browser=pw.chromium.launch(**options)
        ctx=browser.new_context(viewport={'width':1400,'height':940}, accept_downloads=True,offline=True)
        pg=ctx.new_page(); errors=[]; external=[]
        pg.on('pageerror',lambda exc:errors.append(str(exc)))
        pg.on('console',lambda msg:errors.append(msg.text) if msg.type=='error' else None)
        pg.on('request',lambda req:external.append(req.url) if req.url.startswith(('https://','http://')) else None)
        pg.goto(site.as_uri()); assert pg.title().startswith('RotorLab')
        pg.get_by_role('heading',name='Signal workbench').wait_for(); assert pg.locator('#record-id').inner_text()=='I-3-1'
        assert pg.locator('#disagreement-badge').is_visible()
        assert pg.locator('#drivers li').count()==7
        assert len(pg.locator('#bearing option').all())==20
        assert 'Hz' in pg.locator('#peak-value').inner_text(); assert pg.locator('#plot').bounding_box()['width']>350
        assert not errors and not external,(errors,external)
        if '--capture' in sys.argv:
            (ROOT/'docs').mkdir(exist_ok=True); pg.screenshot(path=str(ROOT/'docs'/'workbench.png'))
        lib=json.loads((ROOT/'data'/'library.json').read_text())['records']; bench=json.loads((ROOT/'data'/'benchmark.json').read_text()); rows=bench['rows']
        pg.locator('#freq-mode').click(); assert 'spectrum' in pg.locator('#chart-title').inner_text().lower(); pg.locator('#span-toggle').click(); assert 'out' in pg.locator('#span-toggle').inner_text().lower();pg.locator('#overlay').uncheck()
        pg.locator('[data-stage="0"]').click();assert pg.locator('#record-id').inner_text()=='H-3-0';pg.locator('#bearing').select_option('8');assert pg.locator('#record-id').inner_text()=='H-8-0'
        pg.locator('#inspect-missed').click(); assert pg.locator('#record-id').inner_text()=='I-3-1'
        pg.goto(site.as_uri()+'#O-7-2'); assert pg.locator('#record-id').inner_text()=='O-7-2'
        pg.locator('#nav-bench').click(); pg.locator('#bench-title').wait_for();assert pg.locator('#ledger tr').count()==len(rows); assert pg.locator('#ba').inner_text()==f"{bench['metrics']['balancedAccuracy']*100:.1f}%"
        pg.locator('#ledger-filter').select_option('errors');wrong=[r for r in rows if r['predicted']!=r['actual']];assert pg.locator('#ledger tr').count()==len(wrong)
        pg.locator('#ledger tr button').first.click();assert pg.locator('#record-id').inner_text()==wrong[0]['id'];assert 'miss' in pg.locator('#explanation').inner_text().lower() or 'false' in pg.locator('#explanation').inner_text().lower()
        assert pg.locator('#rms-call').inner_text()==('RMS-only call: Review' if wrong[0]['baselinePredicted']=='flag' else 'RMS-only call: Baseline-like'), 'missing independent baseline call for the selected recording'
        with pg.expect_download() as out: pg.locator('#export-report').click()
        report=json.loads(out.value.path().read_text(encoding='utf-8'));assert report['recording']['id']==wrong[0]['id'] and report['prediction']['label']==wrong[0]['predicted']
        pg.locator('#import-open').click();pg.locator('#load-csv').click();assert len(pg.locator('#import-error').inner_text())>0
        pg.locator('#csv-file').set_input_files({'name':'bad.csv','mimeType':'text/csv','buffer':b'accel\nnot a number'});pg.locator('#rate').fill('8000');pg.locator('#load-csv').click();assert pg.locator('#import-error').inner_text()
        import math
        csv='time_s,accel\n'+'\n'.join(f'{i/8000:.8f},{math.sin(2*math.pi*1000*i/8000):.9f}' for i in range(4096))
        pg.locator('#csv-file').set_input_files({'name':'my-tone.csv','mimeType':'text/csv','buffer':csv.encode()});pg.locator('#load-csv').click();pg.locator('#import-dialog').wait_for(state='hidden'); assert pg.locator('#record-id').inner_text()=='my-tone.csv';assert 'not scored' in pg.locator('#decision').inner_text().lower();assert 'External signal' in pg.locator('.source-detail').inner_text();assert '1,000' in pg.locator('#peak-value').inner_text()
        with pg.expect_download() as out: pg.locator('#export-report').click()
        external_report=json.loads(out.value.path().read_text(encoding='utf-8'));assert external_report['prediction'] is None and external_report['measurements']['peakHz']==1000
        pg.locator('#bearing').select_option('7');pg.locator('[data-stage="2"]').click();pg.locator('#time-mode').click();pg.locator('#overlay').check()
        pg.set_viewport_size({'width':390,'height':844}); assert pg.evaluate('document.documentElement.scrollWidth <= innerWidth')
        if '--capture' in sys.argv: pg.screenshot(path=str(ROOT/'docs'/'mobile.png'),full_page=True)
        pg.locator('#nav-bench').click();assert pg.evaluate('document.documentElement.scrollWidth <= innerWidth'); assert len(lib)==len(rows); assert not errors and not external,(errors,external)
        browser.close(); print(f'Offline Chrome: exercised charts, navigation, {len(rows)} predictions, {len(wrong)} errors, CSV rejection/import, local exports and mobile layout. No network requests or console errors.')

if __name__=='__main__': main()
