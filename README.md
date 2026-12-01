# RotorLab

An offline vibration workbench for inspecting real bearing signals and asking a harder question than “does the detector work?”: **what does it miss on a bearing it has never seen?**

![RotorLab workbench, showing one faulty trace over its healthy reference](docs/workbench.png)

[Watch the captioned walkthrough](docs/RotorLab-walkthrough.mp4) · [Read the case study](docs/CASE_STUDY.md)

## Run it

**Double-click `index.html`.** No install, server, hardware, login or internet connection is required. If a chat or mail preview does not execute scripts, download the file and open it in a modern browser. All application assets and the excerpt library are embedded. The script sends no measurement or upload to a server.

1. Opens on **Bearing 03 / Developing (`I-3-1`)**—a missed developing fault where RMS-only calls **Review** (`+1.87`) while the 7-feature model calls **Baseline-like** (`−0.45`). Use **Inspect a missed fault** (or link directly with `#I-3-1` / `?specimen=I-3-1`) to return to this case from anywhere. Switch between **Healthy**, **Developing**, and **Faulty**, toggle the healthy overlay, zoom, or switch to **Spectrum**.
2. Open **Benchmark → Errors only**, or click **Inspect a missed fault (I-3-1)** to compare all 7 signed feature contributions side by side. See the [case study](docs/CASE_STUDY.md) for the 5-window sensitivity test and CWRU second-rig transfer evaluation.
3. **Import CSV** to explore your own uniformly sampled acceleration. **Export report** saves a JSON file with the chosen signal, measurement settings and model evidence (if applicable), not the raw signal.
4. Press **Ctrl+K** (or **⌘K**) to find a specimen or action. Use **1 / 2** for Workbench / Benchmark outside form fields. Hover or tap the chart to inspect original samples or PSD bins; with the chart focused, use the arrow keys, Home, End and Escape.

## Validation result

One fixed excerpt per recording; both rules train and test on identical, disjoint physical bearings. Developing and faulty are both considered positive. Ground-truth labels come from the source; they are never classifier inputs.

| Model | Balanced accuracy | Sensitivity | Specificity | Missed faults | False alarms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Seven-feature nearest centroid | 82.5% | 70.0% | 95.0% | 12 / 40 | 1 / 20 |
| RMS-only nearest centroid | **90.0%** | **85.0%** | 95.0% | 6 / 40 | 1 / 20 |

**Why leave out a whole bearing?** Each specimen contributes multiple recordings. Letting its healthy trace leak into training while testing its faulty trace answers an easier question. Each of 20 folds here trains on 57 recordings, then scores the three stages of the remaining specimen. Fold-specific scaling is fit only on training readings. The split ledger and every signed contribution are available in [`data/benchmark.json`](data/benchmark.json).

## Signal & model pipeline

```text
Credited float32 archive → fixed 16,384-sample excerpts → shared browser / Node DSP
                                ↓                               ↓
                      waveform + healthy overlay        seven numeric features
                                                                ↓
                                    leave-one-bearing-out classifier + RMS-only baseline
                                                                ↓
                                         recording ledger, explanations, report export
```

The Welch power spectral density estimate uses per-frame mean subtraction, a periodic Hann window, a radix-2 FFT up to 4,096 points, and 50% overlap. Single-sided scaling preserves energy; band-power fractions exclude DC. The seven features are log RMS, log crest factor, log Pearson kurtosis and the fractions of AC power in 0–1, 1–4, 4–10 and 10–21 kHz for the bundled recordings. Workbench values are computed from the selected samples, not prewritten HTML. A same-bearing healthy trace is a visual comparison only.

## Reproduce

Node 20+ for the tests/rebuild. No npm packages to install.

```sh
npm test
npm run build
```

These commands run Node tests, recompute all features and both models from the bundled excerpts, and assemble `index.html`. The original recording excerpts do not need to be re-downloaded. On Windows, `npm.cmd` is an equivalent if a PowerShell execution policy blocks `npm`.

Optional independent numerical check (Python 3.11+ with NumPy):

```sh
python -m pip install numpy
python tests/reference_check.py
python tests/prep_check.py
```

The independent implementation checks the JS features against NumPy's FFT and recomputes both rules’ predictions, margins and confusion matrices. Browser QA uses Playwright and Chromium; set `ROTOR_BROWSER` to a local Chrome executable to reuse it instead of installing Chromium.

```sh
python -m pip install playwright
python -m playwright install chromium
python tests/browser_smoke.py
python tests/interaction_check.py
python tests/layout_check.py --capture
```

The layout check covers 36 states across 320–1,920 px widths. Add `--axe path/to/axe.min.js` for an optional, test-only axe-core audit. The release audit used axe-core 4.14.1; its results are in [`docs/layout-check.json`](docs/layout-check.json). See the [verification report and remaining limits](docs/QA.md). Automated checks do not replace manual screen-reader or cross-browser testing.

To rebuild the excerpts from the original mirror download (about 101 MB; optional):

```sh
python scripts/prepare_clips.py --archive ./downloads/ottawa.npz --download
npm run build
```

The converter verifies the upstream SHA-256 and preserves the float32 values at the original sample rate. See [data attribution and transformation notes](docs/DATA.md). The original 10-second files are not included.

## Local CSV format

`accel` (one column, enter the rate in Hz) or `time_s,accel` (time in seconds, rate inferred). Headers are optional. Use a single axis in m/s², 256–65,536 uniformly sampled rows, 1–192,000 Hz. Gaps, nonfinite data or timing jitter above 2% of the mean interval are rejected rather than silently resampled. No classifier is applied outside the validated dataset. Imported files and reports stay local.

## Interface & motion

Version 2 uses a dark, amber-accented instrument layout, embedded Manrope / IBM Plex Mono fonts, exact-sample chart probes and keyboard specimen search. Locally vendored **anime.js 4.5.0** drives the view entrances, shared selection backgrounds and signal reveals. Motion cancels cleanly on rapid input and respects live reduced-motion preferences; measured values are never interpolated or fabricated for animation.

[Interface decisions and resource adaptations](docs/DESIGN_NOTES.md) document the MotionSites direction and the Motion Primitives, Watermelon UI, Kokonut UI and Bklit UI references. React component ideas were adapted to the existing DOM/canvas stack, not installed as React dependencies. Runtime and font license notices are retained in source and in the standalone page.

The captioned demo records the real offline application. To regenerate it, install ffmpeg and run `python scripts/record_demo.py` (or supply `--ffmpeg path/to/ffmpeg`).

## Portfolio publishing

`index.html` is a complete static site: publish it as an `index.html` on a static host or enable GitHub Pages on the branch and root folder containing the file. Keep the data attribution in the page. No service has been published and no hosting account is required for the local demo.

**Scope:** one laboratory rig, one excerpt per recording, binary screening only. No claim of industrial reliability, failure-time prediction or automatic fault localization. Use the case study to reproduce the results and add a measured experiment of your own.
