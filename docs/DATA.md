# Data, attribution and transformations

The bundled measurements are adapted from **Mert Sehri and Patrick Dumond, University of Ottawa Rolling-element Dataset – Vibration and Acoustic Faults under Constant Load and Speed conditions (UORED-VAFCLS)**, Mendeley Data v5 (2023), DOI `10.17632/y2px5tg92h.5`, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).[1] The source has 60 recordings from 20 bearings; the physical states are healthy, developing fault, and faulty.[1] The companion paper describes the rig and reports vibration in m/s².[7]

**Mirror.** BrainChip repacked the accelerometer channel as float32 in an NPZ archive and retained the first speed value per recording.[8] The recording-level RPM displayed here is that metadata, not an instantaneous tachometer estimate. The project uses the original repository’s contributor names.[1]

**Changes by RotorLab.** The supplied `data/library.json` contains one contiguous 16,384-sample excerpt from each recording, beginning at zero-based index 84,000. Amplitudes and the original 42 kHz sampling rate are unchanged. Little-endian float32 bytes are base64 encoded so a single HTML file can load offline. Mean subtraction and PSD analysis occur later and do not modify the archived excerpts. No artificial waveform is substituted for a recording. Included recordings and their adaptations remain CC BY 4.0; no author or institution endorses this project.

**Reproducibility.** `scripts/prepare_clips.py` checks the SHA-256 of the entire archive before extracting any data. The expected digest, also published by the mirror, is `4ba82c0c36a38fb2afc1428c46a84264093da8c6084d4e471dbf00c9679c9c98`.[8] See the README to reproduce the pipeline.

## Sources

[1] https://data.mendeley.com/datasets/y2px5tg92h/5 — Sehri and Dumond: University of Ottawa Rolling-element Dataset (v5)
[7] https://pmc.ncbi.nlm.nih.gov/articles/PMC10331275 — Sehri, Dumond and Bouchard: experimental design and measurement units
[8] https://data.brainchip.com/dataset-mirror/uored_vafcls/readme.txt — BrainChip NPZ mirror: transformations, schema and checksum
