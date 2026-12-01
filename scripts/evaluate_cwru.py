"""Evaluate frozen Ottawa-trained models on a second bearing rig (CWRU).

Downloads a predetermined, balanced subset of CWRU Drive-End recordings
(48 kHz Normal + DE48 faults, plus 12 kHz DE12 faults) from
srigas/CWRU_Bearing_NumPy, converts g -> m/s^2 (9.80665), extracts
16,384-sample excerpts using the exact RotorSignal/NumPy DSP pipeline,
and evaluates frozen Ottawa-trained RMS-only and 7-feature models.
"""
from __future__ import annotations

import json
import math
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
CWRU_DIR = ROOT / 'downloads' / 'cwru'
BASE_URL = 'https://raw.githubusercontent.com/srigas/CWRU_Bearing_NumPy/main/Data'
G_TO_MS2 = 9.80665
CLIP_LEN = 16384

RPMS = [1797, 1772, 1750, 1730]
# Predetermined balanced subset: 4 Normal (48 kHz), 12 DE48 (48 kHz), 12 DE12 (12 kHz)
FILES_48K = [
    (rpm, f'{rpm}_Normal.npz', 'baseline', 'Normal', 48000) for rpm in RPMS
] + [
    (rpm, f'{rpm}_{fault}_7_DE48.npz', 'flag', fault, 48000)
    for rpm in RPMS
    for fault in ('IR', 'B', 'OR@6')
]
FILES_12K = [
    (rpm, f'{rpm}_{fault}_7_DE12.npz', 'flag', fault, 12000)
    for rpm in RPMS
    for fault in ('IR', 'B', 'OR@6')
]


def ensure_file(rpm: int, filename: str) -> Path:
    CWRU_DIR.mkdir(parents=True, exist_ok=True)
    dest = CWRU_DIR / filename
    if not dest.exists():
        folder = urllib.parse.quote(f'{rpm} RPM')
        url = f'{BASE_URL}/{folder}/{urllib.parse.quote(filename)}'
        urllib.request.urlretrieve(url, dest)
    return dest


def analyze_numpy(samples: np.ndarray, rate: int) -> dict:
    x = np.asarray(samples, dtype=np.float64)
    ac = x - np.mean(x)
    var = float(np.mean(ac * ac))
    rms = math.sqrt(var)
    crest = float(np.max(np.abs(ac)) / rms) if rms else 0.0
    kurtosis = float(np.mean(ac ** 4) / (var * var)) if var else 0.0

    n = 2 ** int(math.floor(math.log2(min(4096, len(x)))))
    w = 0.5 - 0.5 * np.cos(2 * np.pi * np.arange(n) / n)
    norm = rate * float(np.sum(w * w))
    frames = []
    for start in range(0, len(x) - n + 1, n // 2):
        frame = x[start:start + n]
        frame = (frame - np.mean(frame)) * w
        spec = np.fft.rfft(frame)
        power = spec.real ** 2 + spec.imag ** 2
        power[1:-1] *= 2.0
        frames.append(power)
    psd = np.mean(frames, axis=0) / norm
    freqs = np.arange(len(psd)) * (rate / n)
    ac_psd = psd[1:]
    ac_freqs = freqs[1:]
    total = float(np.sum(ac_psd))
    if total > 0:
        b0 = float(np.sum(ac_psd[ac_freqs < 1000])) / total
        b1 = float(np.sum(ac_psd[(ac_freqs >= 1000) & (ac_freqs < 4000)])) / total
        b2 = float(np.sum(ac_psd[(ac_freqs >= 4000) & (ac_freqs < 10000)])) / total
        b3 = float(np.sum(ac_psd[ac_freqs >= 10000])) / total
    else:
        b0 = b1 = b2 = b3 = 0.0
    log10 = lambda v: math.log10(max(v, 1e-12))
    return {
        'rms': rms,
        'crest': crest,
        'kurtosis': kurtosis,
        'bands': [b0, b1, b2, b3],
        'features': [log10(rms), log10(crest), log10(kurtosis), b0, b1, b2, b3],
    }


def fit_ottawa_frozen(ottawa_rows: list[dict], dims: list[int]) -> dict:
    x = np.array([[r['features'][d] for d in dims] for r in ottawa_rows], dtype=np.float64)
    y = np.array([0 if r['stage'] == 0 else 1 for r in ottawa_rows])
    means = np.mean(x, axis=0)
    stds = np.std(x, axis=0, ddof=0)
    z = (x - means) / np.where(stds == 0, 1.0, stds)
    c0 = np.mean(z[y == 0], axis=0)
    c1 = np.mean(z[y == 1], axis=0)
    return {'dims': dims, 'means': means, 'stds': stds, 'c_base': c0, 'c_flag': c1}


def predict_frozen(model: dict, features: list[float]) -> tuple[str, float]:
    contribs = []
    for i, d in enumerate(model['dims']):
        if model['stds'][i] == 0:
            contribs.append(0.0)
        else:
            z = (features[d] - model['means'][i]) / model['stds'][i]
            b = model['c_base'][i]
            f = model['c_flag'][i]
            contribs.append(float((f - b) * ((z - b) + (z - f))))
    margin = float(sum(contribs))
    return ('flag' if margin > 0 else 'baseline'), margin


def score_predictions(rows: list[dict], key: str) -> dict:
    tp = sum(1 for r in rows if r['actual'] == 'flag' and r[key] == 'flag')
    fn = sum(1 for r in rows if r['actual'] == 'flag' and r[key] == 'baseline')
    tn = sum(1 for r in rows if r['actual'] == 'baseline' and r[key] == 'baseline')
    fp = sum(1 for r in rows if r['actual'] == 'baseline' and r[key] == 'flag')
    sens = tp / (tp + fn) if (tp + fn) else 0.0
    spec = tn / (tn + fp) if (tn + fp) else 0.0
    return {
        'balancedAccuracy': (sens + spec) / 2 if (tp + fn) and (tn + fp) else None,
        'sensitivity': sens if (tp + fn) else None,
        'specificity': spec if (tn + fp) else None,
        'tp': tp, 'fn': fn, 'tn': tn, 'fp': fp, 'total': len(rows),
    }


def main() -> None:
    ottawa = json.loads((ROOT / 'data' / 'features.json').read_text(encoding='utf-8'))
    frozen_rms = fit_ottawa_frozen(ottawa, [0])
    frozen_7 = fit_ottawa_frozen(ottawa, list(range(7)))

    rows_48k = []
    for rpm, fname, actual, fault, rate in FILES_48K:
        path = ensure_file(rpm, fname)
        with np.load(path) as npz:
            sig = npz['DE'].reshape(-1)[:CLIP_LEN] * G_TO_MS2
        a = analyze_numpy(sig, rate)
        p_rms, m_rms = predict_frozen(frozen_rms, a['features'])
        p_7, m_7 = predict_frozen(frozen_7, a['features'])
        rows_48k.append({
            'id': fname.replace('.npz', ''),
            'rpm': rpm, 'fault': fault, 'rate': rate, 'actual': actual,
            'rms_ms2': a['rms'],
            'pred_rms': p_rms, 'margin_rms': m_rms,
            'pred_7': p_7, 'margin_7': m_7,
        })

    rows_12k = []
    for rpm, fname, actual, fault, rate in FILES_12K:
        path = ensure_file(rpm, fname)
        with np.load(path) as npz:
            sig = npz['DE'].reshape(-1)[:CLIP_LEN] * G_TO_MS2
        a = analyze_numpy(sig, rate)
        p_rms, m_rms = predict_frozen(frozen_rms, a['features'])
        rows_12k.append({
            'id': fname.replace('.npz', ''),
            'rpm': rpm, 'fault': fault, 'rate': rate, 'actual': actual,
            'rms_ms2': a['rms'],
            'pred_rms': p_rms, 'margin_rms': m_rms,
        })

    # Separate CWRU-calibrated (leave-one-RPM-out on 48 kHz subset) check
    cwru_loor_rms, cwru_loor_7 = [], []
    # Build feature rows for 48k
    feat_48k = []
    for rpm, fname, actual, fault, rate in FILES_48K:
        with np.load(CWRU_DIR / fname) as npz:
            sig = npz['DE'].reshape(-1)[:CLIP_LEN] * G_TO_MS2
        feat_48k.append({
            'rpm': rpm, 'actual': actual,
            'stage': 0 if actual == 'baseline' else 2,
            'features': analyze_numpy(sig, rate)['features'],
        })
    for row in feat_48k:
        train = [r for r in feat_48k if r['rpm'] != row['rpm']]
        m_rms = fit_ottawa_frozen(train, [0])
        m_7 = fit_ottawa_frozen(train, list(range(7)))
        p_rms, _ = predict_frozen(m_rms, row['features'])
        p_7, _ = predict_frozen(m_7, row['features'])
        cwru_loor_rms.append({'actual': row['actual'], 'pred': p_rms})
        cwru_loor_7.append({'actual': row['actual'], 'pred': p_7})

    summary = {
        'dataset': 'CWRU Bearing Data Center (via srigas/CWRU_Bearing_NumPy)',
        'units': 'Raw g converted to m/s^2 (* 9.80665)',
        'frozen_48k_rms': score_predictions(rows_48k, 'pred_rms'),
        'frozen_48k_7feat': score_predictions(rows_48k, 'pred_7'),
        'frozen_12k_faults_only_rms': score_predictions(rows_12k, 'pred_rms'),
        'cwru_leave_one_rpm_out_48k_rms': score_predictions(cwru_loor_rms, 'pred'),
        'cwru_leave_one_rpm_out_48k_7feat': score_predictions(cwru_loor_7, 'pred'),
        'sample_rms_ranges_ms2': {
            'cwru_normal': [min(r['rms_ms2'] for r in rows_48k if r['actual'] == 'baseline'),
                            max(r['rms_ms2'] for r in rows_48k if r['actual'] == 'baseline')],
            'cwru_fault_48k': [min(r['rms_ms2'] for r in rows_48k if r['actual'] == 'flag'),
                               max(r['rms_ms2'] for r in rows_48k if r['actual'] == 'flag')],
            'cwru_fault_12k': [min(r['rms_ms2'] for r in rows_12k),
                               max(r['rms_ms2'] for r in rows_12k)],
        },
        'rows_48k': rows_48k,
        'rows_12k': rows_12k,
    }
    out_path = ROOT / 'data' / 'cwru_transfer.json'
    out_path.write_text(json.dumps(summary, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({k: v for k, v in summary.items() if k not in ('rows_48k', 'rows_12k')}, indent=2))


if __name__ == '__main__':
    main()
