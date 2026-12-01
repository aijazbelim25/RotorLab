"""Record the offline app with synchronized explanatory captions; encode with ffmpeg.

Requires Playwright, Chromium (or ROTOR_BROWSER), and ffmpeg on PATH or --ffmpeg.
No mock screens, synthetic application results, or runtime network access.
"""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--ffmpeg', default=shutil.which('ffmpeg') or 'ffmpeg')
    parser.add_argument('--output', type=Path, default=ROOT / 'docs' / 'RotorLab-walkthrough.mp4')
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix='rotorlab-video-', dir=os.environ.get('TMPDIR')) as directory:
        work = Path(directory)
        captions, errors, requests = [], [], []
        with sync_playwright() as pw:
            options = {'headless': True}
            if os.environ.get('ROTOR_BROWSER'):
                options['executable_path'] = os.environ['ROTOR_BROWSER']
            browser = pw.chromium.launch(**options)
            context = browser.new_context(viewport={'width': 1440, 'height': 1160}, record_video_dir=str(work), record_video_size={'width': 1440, 'height': 1160}, offline=True)
            # Capture captions in the same frame as the UI, avoiding clock drift.
            context.add_init_script('''document.addEventListener('DOMContentLoaded', () => {
                const band = document.createElement('div');
                band.id = '__demo-caption';
                band.setAttribute('aria-hidden','true');
                band.textContent = 'Real bearing recordings. On-device analysis. Fully offline.';
                Object.assign(band.style, {position:'fixed',left:'0',right:'0',bottom:'0',height:'100px',display:'flex',alignItems:'center',justifyContent:'center',padding:'0 30px',boxSizing:'border-box',zIndex:'2147483647',background:'#0b0e11',borderTop:'1px solid #29313a',color:'#e6e9ed',font:'24px "IBM Plex Mono",monospace',textAlign:'center',pointerEvents:'none'});
                document.body.style.paddingBottom = '100px';
                document.body.append(band);
            });''')
            page = context.new_page()
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.on('request', lambda request: requests.append(request.url) if request.url.startswith(('http:', 'https:')) else None)
            began = time.monotonic()

            def scene(text):
                page.locator('#__demo-caption').evaluate('(el,text) => el.textContent=text', text)
                assert page.locator('#__demo-caption').inner_text() == text
                captions.append(text)

            page.goto((ROOT / 'index.html').as_uri())
            page.evaluate('document.fonts.ready')
            scene('Real bearing recordings. On-device analysis. Fully offline.')
            page.wait_for_timeout(2200)
            scene('Compare recording stages. The waveform is measured data, not a simulation.')
            page.locator('[data-stage="0"]').click()
            page.wait_for_timeout(1600)
            page.locator('[data-stage="2"]').click()
            page.wait_for_timeout(2000)
            scene('Inspect the original samples with the live chart probe.')
            box = page.locator('#plot').bounding_box()
            page.mouse.move(box['x'] + box['width'] * .35, box['y'] + box['height'] * .5)
            page.mouse.move(box['x'] + box['width'] * .7, box['y'] + box['height'] * .5, steps=45)
            page.wait_for_timeout(1600)
            scene('Switch to the Welch spectrum. Hover to inspect exact frequency bins.')
            page.locator('#freq-mode').click()
            page.wait_for_timeout(800)
            page.mouse.move(box['x'] + box['width'] * .45, box['y'] + box['height'] * .5)
            page.wait_for_timeout(1900)
            scene('Same held-out bearings: RMS-only outperformed the seven-feature model.')
            page.locator('#nav-bench').click()
            page.wait_for_timeout(2800)
            scene('Filter the failures. Inspect a miss instead of hiding it.')
            page.locator('#ledger-filter').select_option('errors')
            page.wait_for_timeout(1000)
            page.locator('#ledger tr button').first.click()
            assert page.locator('#record-id').inner_text() == 'I-3-1'
            page.wait_for_timeout(2400)
            scene('Ctrl+K: jump directly to a specimen or action.')
            page.keyboard.press('Control+k')
            page.wait_for_timeout(600)
            page.locator('#command-query').fill('08')
            page.wait_for_timeout(1700)
            page.keyboard.press('Enter')
            assert page.locator('#record-id').inner_text() == 'O-8-1'
            page.wait_for_timeout(1400)
            scene('A transparent inspection instrument. Not a maintenance diagnosis.')
            page.locator('#bearing').select_option('7')
            page.locator('[data-stage="2"]').click()
            page.locator('#time-mode').click()
            page.wait_for_timeout(2400)
            ended = time.monotonic() - began
            video = page.video
            context.close()
            source = Path(video.path())
            browser.close()
        assert not errors and not requests, (errors, requests)
        args.output.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run([args.ffmpeg, '-hide_banner', '-loglevel', 'warning', '-y', '-i', str(source), '-c:v', 'libx264', '-crf', '19', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', str(args.output)], cwd=work, check=True)
        assert args.output.is_file() and args.output.stat().st_size > 100000
        print(json.dumps({'video': str(args.output), 'bytes': args.output.stat().st_size, 'wallClockSeconds': round(ended, 2), 'scenes': len(captions), 'browserErrors': errors, 'httpRequests': requests}, indent=2))


if __name__ == '__main__':
    main()
