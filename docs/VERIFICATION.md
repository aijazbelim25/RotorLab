# Local verification

These are checks on the shipped implementation, not a reliability guarantee for field equipment.

| Check | Observed result |
| --- | --- |
| `npm test` | 35 Node tests passed. Includes known-tone energy, invalid input, CSV parsing, exact model ties, bearing-group splits and CLI validation. |
| `python tests/prep_check.py` | Excerpt identity and float32 byte preservation passed. |
| `python tests/reference_check.py` | Independent NumPy FFT agreed with all 60 feature vectors; independent grouped classification agreed with all 60 decisions and margins for each model. |
| `python tests/browser_smoke.py` | Desktop Chrome, offline `file:` URL: default trace, waveform/spectrum, zoom, overlay, bearing and stage switching, benchmark error drill-down, rejected/accepted CSV, read-back of exported JSON, and narrow-screen layout passed. No HTTP(S) requests or console errors during that flow. |
| Video | The captioned walkthrough was captured from real states of the app and encoded as a 29-second H.264 MP4. |

The notebook-style alternative to screenshots is the machine-readable [`benchmark.json`](../data/benchmark.json) with one out-of-fold row per recording. Both the original release and the float32 mirror are credited in [DATA.md](DATA.md). The CI workflow is provided for a future repository; these results were run locally, not on a hosted CI service.
