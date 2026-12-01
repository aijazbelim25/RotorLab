# RotorLab · What a vibration amplitude baseline caught

**Engineering question.** If a classifier has never seen this physical bearing, can a short vibration measurement help it distinguish healthy operation from a developing or established fault—and does a simpler RMS-only baseline's advantage survive excerpt-window variation and transfer to a second rig?

## Compact results table

All Ottawa evaluations use leave-one-bearing-out validation across 20 physical bearings (all stages/windows of the held-out bearing excluded from training). Developing and faulty stages are both positive (`flag`).

| Experiment | Model | Balanced accuracy | Faults caught | Missed faults | False alarms | Scope / denominator |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Ottawa fixed excerpt (`84,000`) | 7-feature centroid | 82.5% | 28 / 40 | 12 / 40 | 1 / 20 | 60 recordings, 20 bearings |
| Ottawa fixed excerpt (`84,000`) | **RMS-only centroid** | **90.0%** | **34 / 40** | **6 / 40** | 1 / 20 | 60 recordings, 20 bearings |
| Ottawa 5-window sensitivity | 7-feature centroid | 84.0% | 146 / 200 | 54 / 200 | 5 / 100 | 300 windows (60 rec × 5), 20 bearings |
| Ottawa 5-window sensitivity | **RMS-only centroid** | **90.8%** | **173 / 200** | **27 / 200** | 5 / 100 | 300 windows (60 rec × 5), 20 bearings |
| CWRU 48 kHz (`DE48`, frozen Ottawa) | 7-feature centroid | 50.0% | 0 / 12 | 12 / 12 | 0 / 4 | 16 recordings (4 Normal, 12 Fault), 4 RPMs |
| CWRU 48 kHz (`DE48`, frozen Ottawa) | **RMS-only centroid** | **66.7%** | **4 / 12** | **8 / 12** | 0 / 4 | 16 recordings (4 Normal, 12 Fault), 4 RPMs |
| CWRU 12 kHz (`DE12`, frozen Ottawa) | RMS-only (band-compatible) | — | 0 / 12 | 12 / 12 | — | 12 fault recordings only (7-feat incompatible) |
| CWRU 48 kHz (retrained, leave-1-RPM-out) | RMS-only / 7-feature | 87.5% / 100.0% | 9/12 / 12/12 | 3/12 / 0/12 | 0 / 4 | 16 recordings on same CWRU rig (not frozen transfer) |

Balanced accuracy weights healthy specificity and fault sensitivity equally. Window counts (`300`) are not independent bearings (`20`) or independent recordings (`60`).

## Two clicks worth showing

- **I-3-1: a miss (default landing case, `#I-3-1`).** RotorLab opens on `I-3-1` (Bearing 03, developing inner-race fault) and provides a one-click **Inspect a missed fault** action. `log10(RMS)` strongly favors review (`+1.87`), so the RMS-only rule catches it (`+1.87`). However, four other features pull negative (`0–1 kHz`: `-1.32`, `10–21 kHz`: `-0.63`, `4–10 kHz`: `-0.30`, `crest factor`: `-0.29`), moving the seven-feature net margin to `-0.45` (`Baseline-like`). Extra features are not automatically extra information.
- **O-7-2: a hit (`#O-7-2`).** On Bearing 07, compare Healthy (`H-7-0`) with Faulty (`O-7-2`): RMS rises from **2.82 to 22.26 m/s²** with high kurtosis, so both models call for review.

## Does the simpler model's advantage survive new tests?

1. **Excerpt-window sensitivity (survives).** Using five predetermined, non-overlapping `16,384`-sample windows (`start = 0, 84000, 168000, 252000, 336000`) per Ottawa recording (`scripts/window_sensitivity.py`), **5 / 60 recordings (`8.3%`) across 4 / 20 bearings** flip prediction under the 7-feature model (`I-3-1`, `O-8-1`, `O-8-2` with margin `-3.63` to `+9.14`, `B-12-1`, and `C-20-2`). Under RMS-only, only **1 / 60 recording (`1.7%`, `C-18-1`)** flips. RMS-only remains both more accurate (`90.8%` vs `84.0%` across 300 windows) and 5× more stable across window placement.
2. **Cross-rig transfer to CWRU (fails without rig calibration — negative result preserved).** Evaluated on a balanced subset of the CWRU Bearing Data Center (`srigas/CWRU_Bearing_NumPy`, `doi:10.3390/s24165310`, 2 HP Reliance Electric motor, Drive-End accelerometer, raw `g` converted to `m/s²` via `× 9.80665`, 16,384-sample excerpts, 1730/1750/1772/1797 RPM) with Ottawa-trained scaling, centroids, and `margin > 0` threshold frozen (`scripts/evaluate_cwru.py`):
   - **Absolute level shift:** CWRU Normal RMS (`0.62–0.71 m/s²`) and many CWRU faults (`1.39–12.56 m/s²` at 48 kHz; `1.35–6.60 m/s²` at 12 kHz) sit below Ottawa's healthy baseline (`~2.8 m/s²`). As a result, frozen RMS-only catches only `4 / 12` 48 kHz faults (`66.7%` balanced accuracy, `0 / 4` false alarms) and `0 / 12` 12 kHz faults.
   - **Spectral shift & band incompatibility:** Frozen 7-feature catches `0 / 12` 48 kHz faults (`50.0%` balanced accuracy, `0 / 4` false alarms) because spectral band ratios differ across rigs. At 12 kHz (`DE12`, Nyquist `6 kHz`), Ottawa's `4–10 kHz` and `10 kHz–Nyquist` bands are unsupported, leaving only the RMS-only baseline compatible.
   - **Separate rig-calibrated check:** Retraining on CWRU 48 kHz (leave-one-RPM-out across the 4 loads, same rig) yields `87.5%` (RMS-only, `9/12` faults) and `100.0%` (7-feature, `12/12` faults), confirming the features separate CWRU faults once rig-specific baseline scaling is learned—but frozen thresholds do **not** transfer across rigs.

## What to do with the result

Start with RMS-only for within-rig screening (`90.0%` vs `82.5%` balanced accuracy, `1/60` vs `5/60` window-sensitive recordings), and keep the spectrum and seven-feature breakdown as diagnostic inspection tools. Never deploy a frozen vibration threshold onto a different machine or mounting without measuring that rig's healthy baseline first.

## Make the portfolio entry yours

1. Using an accelerometer logger, record a stationary table with a desk fan **off** and **on** (`time_s,accel` in m/s²), import into RotorLab, and verify spectra only below half the sampling rate.
2. Export two local JSON reports and document your axis, sample rate, and mounting honestly.
