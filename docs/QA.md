# RotorLab / release verification

The checks below were executed against the generated offline application, not only its source modules.

## Automated checks

| Check | Observed result |
| --- | --- |
| Node numerical, model, CSV, benchmark and artifact tests | 36 passed; 0 failed |
| Browser interaction tests | 6 passed; includes actual touch-enabled mobile taps |
| Responsive layout states | 36 passed: 4 views × 9 widths from 320 to 1,920 px |
| axe-core 4.14.1 audits | 8 desktop/mobile audits; 0 reported violations with WCAG 2/2.1/2.2 A and AA tags |
| End-to-end offline smoke | Charts, navigation, all 60 prediction rows, error filtering, CSV rejection/import and JSON export passed |
| Independent numerical reference | NumPy agreed on all 60 feature vectors and both sets of 60 decisions/margins |
| Deterministic excerpt converter | Original float32 excerpt test passed |
| Runtime network / browser errors | No attempted HTTP(S) requests or console errors in the exercised offline flows |
| Scientific invariance | DSP, model, importer and all three data JSON files matched the pre-redesign SHA-256 values |
| Release source scan and local documentation links | No flagged added-source patterns or broken local links |

`layout-check.json` and `release-check.json` contain the recorded machine-readable results. These are release snapshots, not live status indicators.

## Visual and interaction review

Desktop and mobile screenshots were inspected. Refinements increased technical-text readability, labeled the shared zero origin on signed evidence bars and enlarged secondary mobile touch targets. The comparison chart uses the true model scores on a shared zero-based axis.

An independent source review found no security concern and identified one mobile defect: a tap did not reveal the chart probe. The defect was reproduced in a touch-enabled browser before changing production code. The new regression now checks that tapping reveals the original-sample probe, a second tap updates it, Spectrum taps work, and blur / scroll cancellation clears it. All six interaction tests passed after the fix.

Command-search accessibility defects were also reproduced and fixed: visible labels now agree with accessible names, including the spacing between the specimen label and keyboard hint. First-Escape dismissal is tested with a nonempty search.

The captioned walkthrough records actual browser interactions. Captions are captured in the same frames as the interface to avoid subtitle-clock drift; representative decoded video frames were visually inspected. Its 25 fps encoding is a video property, not a claim about application frame rate.

## Re-run

```sh
npm run build
npm test
python tests/prep_check.py
python tests/reference_check.py
python tests/browser_smoke.py
python tests/interaction_check.py
python tests/layout_check.py --capture --axe path/to/axe.min.js
```

Python checks need NumPy / Playwright as described in the README. `ROTOR_BROWSER` can select an installed Chrome executable; otherwise Playwright uses its installed Chromium.

## Limits of verification

Testing used Chrome on Windows. Safari, Firefox, real-device hardware and manual screen-reader audits have not been completed. Automated accessibility passes do not establish complete WCAG conformance. Model results remain limited to the credited laboratory dataset; the interface redesign does not expand their scientific validity.

The project has not been published to a hosting account. `index.html` can be opened directly or deployed as a static site.
