"""Responsive/offline QA. Optional axe-core injection is test-only, never shipped.

py -3.12 tests/layout_check.py --capture --axe path/to/axe.min.js
"""
import argparse
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--capture', action='store_true')
    parser.add_argument('--axe', type=Path)
    parser.add_argument('--report', type=Path, default=ROOT / 'docs' / 'layout-check.json')
    args = parser.parse_args()
    report = {'viewports': [], 'accessibility': [], 'errors': [], 'httpRequests': [], 'layoutIssues': []}
    with sync_playwright() as pw:
        options = {'headless': True}
        if os.environ.get('ROTOR_BROWSER'):
            options['executable_path'] = os.environ['ROTOR_BROWSER']
        browser = pw.chromium.launch(**options)
        for width in [320, 360, 390, 650, 768, 1024, 1280, 1440, 1920]:
            ctx = browser.new_context(viewport={'width': width, 'height': 1060 if width > 650 else 844}, offline=True, reduced_motion='reduce')
            page = ctx.new_page()
            page.on('pageerror', lambda error: report['errors'].append(str(error)))
            page.on('console', lambda message: report['errors'].append(message.text) if message.type == 'error' else None)
            page.on('request', lambda request: report['httpRequests'].append(request.url) if request.url.startswith(('http:', 'https:')) else None)
            page.goto((ROOT / 'index.html').as_uri())
            page.evaluate('document.fonts.ready')
            for view in ['work', 'bench', 'command', 'import']:
                if view == 'bench':
                    page.locator('#nav-bench').click()
                elif view == 'command':
                    page.keyboard.press('Control+k')
                elif view == 'import':
                    page.keyboard.press('Escape')
                    page.locator('#nav-work').click()
                    page.locator('#import-open').click()
                dimensions = page.evaluate('({viewport:innerWidth,document:document.documentElement.scrollWidth})')
                if dimensions['document'] > dimensions['viewport']:
                    report['layoutIssues'].append({'width': width, 'view': view, 'dimensions': dimensions})
                report['viewports'].append({'width': width, 'view': view, 'noOverflow': dimensions['document'] <= width})
                if width <= 650 and view == 'work':
                    undersized = page.evaluate('''() => [...document.querySelectorAll('button:not(:disabled),#overlay-label')].filter(el => el.getClientRects().length).map(el => ({id:el.id || el.textContent.trim(),width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height})).filter(r => r.width < 44 || r.height < 44)''')
                    if undersized:
                        report['layoutIssues'].append({'width':width,'view':view,'undersizedTapTargets':undersized})
                if args.axe and width in [390, 1440]:
                    if view == 'work':
                        page.add_script_tag(path=str(args.axe))
                    audit = page.evaluate("""async () => {
                        const result = await axe.run(document, {runOnly:{type:'tag', values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22a','wcag22aa']}});
                        return {passes:result.passes.length,violations:result.violations.map(v=>({id:v.id,impact:v.impact,description:v.description,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}))};
                    }""")
                    report['accessibility'].append({'width': width, 'view': view, **audit})
                if args.capture and width in [390, 1440]:
                    name = ('workbench' if width == 1440 else 'mobile') if view == 'work' else f'{view}-{width}'
                    page.screenshot(path=str(ROOT / 'docs' / f'{name}.png'), full_page=view == 'work')
            ctx.close()
        browser.close()
    report['checkedStates'] = len(report['viewports'])
    report['accessibilityAudits'] = len(report['accessibility'])
    report['accessibilityViolations'] = sum(len(a['violations']) for a in report['accessibility'])
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, indent=2), encoding='utf-8')
    print(json.dumps({k: v for k, v in report.items() if k != 'viewports'}, indent=2))
    assert not report['errors'], 'browser errors'
    assert not report['httpRequests'], 'offline page attempted network access'
    assert not report['layoutIssues'], 'responsive overflow'
    assert not report['accessibilityViolations'], 'automated accessibility violations'


if __name__ == '__main__':
    main()
