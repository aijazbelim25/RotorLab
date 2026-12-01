# RotorLab / interface and motion

## Design direction

**Primary surface: Command / Inspect.** The waveform and its measured properties lead; navigation, provenance and model evidence support the inspection. This is an analytical instrument, not a landing page with decorative statistics.

The original cream/green interface was replaced with charcoal surfaces, an amber signal accent and a quieter healthy-reference green. Manrope carries headings and interface copy; IBM Plex Mono carries measurements and acquisition metadata. Both fonts are embedded in the offline build. The original data, numerical kernel and held-out evaluation remain the authority.

## Requested resources: what was actually used

The request's “Coconut UI” and “Backlit UI” were interpreted as **Kokonut UI** and **Bklit UI**, which match the described component libraries.

| Resource | Reference inspected | Application in RotorLab |
| --- | --- | --- |
| MotionSites | Agent Wave example and craft/review guidance | Restrained dark composition, deliberate hierarchy, one accent, staggered entrance and screenshot-based refinement. No Vesper branding, copied marketing content or external hero media. |
| Motion Primitives | `animated-background.tsx` | Shared active-selection background, ported to native DOM elements and driven by anime.js rather than React/Framer Motion. |
| Watermelon UI | `gridline-dashboard` registry | Navigation rail, aligned workspace panels and technical density informed the composition. Its React dashboard source is not shipped. |
| Kokonut UI | `slide-text-button` registry | Two-layer button labels reveal a related action on hover/focus. Implemented in CSS with the accessible primary name retained. |
| Bklit UI | `line-chart` registry | Crosshair, tooltip and acquisition/reveal patterns adapted to the existing canvas renderer. The actual probe reads original samples and PSD bins, not downsampled display points. Its chart package is not a runtime dependency. |
| anime.js | Pinned `4.5.0` UMD distribution | The actual animation engine is vendored, embedded and used directly. There is no runtime CDN. |

These are adaptations in the existing plain-JavaScript/CSS/canvas architecture, not claims that all five React libraries were installed.

## Motion contract

- **Entrance:** panels settle over 650 ms with a bounded 55 ms stagger. Content remains usable; motion does not gate an action.
- **Selected controls:** one shared indicator follows the active stage/chart/navigation control over 440 ms.
- **Acquisition:** the newly measured trace is revealed over 540 ms. Samples, amplitudes, feature values and percentages are not numerically tweened.
- **Readouts:** short 330 ms opacity/position transitions distinguish changed measurements without count-up effects.
- **Dialogs:** 340 ms entrance, native modal focus handling, explicit first-Escape dismissal for command search.
- **Interruption:** a new animation replaces the old one on the same element; the final selected state wins after rapid input.
- **Reduced motion:** the live system preference cancels and settles active animation. The no-library fallback also leaves a fully usable static instrument.
- **No idle loops:** animation is tied to navigation, selection or inspection, not a decorative perpetual loop.

## Inspection interactions

- Hover/tap the waveform for the exact mean-centered original sample and timestamp.
- Inspect exact PSD bins in Spectrum mode. The waveform display still uses min/max aggregation to preserve narrow impulses.
- Focus the chart: arrows move the probe, Home/End jump to its bounds, Escape clears it.
- Ctrl+K / Command+K searches specimens and actions. Arrow keys navigate; Enter opens; Escape closes even when the search text is nonempty.
- 1 / 2 switches views outside inputs and dialogs. Shortcuts do not steal numeric input from the CSV sample-rate field.
- The model comparison uses the same zero-to-100-percent scale for both real scores: the RMS-only baseline's better result is not visually minimized.
- Contribution bars have a shared zero origin and signed values. They are not confidence meters.
- External CSVs receive measurements, not Ottawa classifier decisions; provenance text switches with the source.

## Responsive and accessibility checks

`tests/layout_check.py` covers Workbench, Benchmark, command search and CSV import at nine widths from 320 to 1,920 px. It checks page overflow, browser errors, attempted HTTP(S) access and mobile workbench tap targets of at least 44 px. Optional axe-core injection is confined to testing.

The release audit used axe-core 4.14.1 on the four views at desktop and mobile sizes with WCAG 2 / 2.1 / 2.2 A and AA tags. See `layout-check.json` for the actual results. Desktop/mobile screenshots were inspected and the two weakest areas—technical-text readability and signed-bar/touch affordances—were refined.

Automated checks are not a claim of complete accessibility conformance. Manual screen-reader testing and Firefox/Safari validation have not been performed. No universal frame-rate claim is made from a single local browser.

## Reproducibility and packaging

- `npm run build` recomputes the features and benchmark, then generates one offline `index.html`.
- `npm test` checks the numerical/model/import/build contracts, including retained runtime licenses.
- `python tests/interaction_check.py` checks probes, rapid selection/reduced motion, truthful bar geometry and command search against the real offline artifact.
- `python tests/browser_smoke.py` exercises the end-to-end inspection/import/export/benchmark paths and reads exported JSON.
- `python scripts/record_demo.py` records actual application interactions with frame-synchronized captions and encodes the result with ffmpeg. The resulting video is not a sequence of mock screens.

## Resource provenance

- MotionSites reference: https://motionsites.ai/?prompt=agent-wave
- MotionSites skill source: https://github.com/Motionsites-AI/claude-skill
- Motion Primitives background source: https://github.com/ibelick/motion-primitives/blob/main/components/core/animated-background.tsx
- Watermelon reference registry: https://registry.watermelon.sh/r/gridline-dashboard.json
- Kokonut reference registry: https://kokonutui.com/r/slide-text-button.json
- Bklit reference registry: https://bklit.com/r/line-chart.json
- anime.js pinned distribution: https://registry.npmjs.org/animejs/-/animejs-4.5.0.tgz

Runtime/license notices are retained under `web/vendor` and `web/fonts` and embedded in the standalone page under Method → Third-party software & font notices. Dataset credit and its transformation notes remain in `DATA.md` and in the application.
