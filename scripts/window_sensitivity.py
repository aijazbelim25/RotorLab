"""Test sensitivity to excerpt selection across 5 predetermined 16,384-sample windows.

Keeps all windows from the same physical bearing in the same fold
(leave-one-bearing-out across 20 bearings, 60 recordings, 5 windows = 300 windows).
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / 'downloads' / 'ottawa.npz'
WINDOW_STARTS = [0, 84000, 168000, 252000, 336000]
CLIP_LEN = 16384
CODES = {'Healthy': 'H', 'Outer': 'O', 'Inner': 'I', 'Ball': 'B', 'Cage': 'C'}


def analyze_numpy(samples: np.ndarray, rate: int) -> list[float]:
    x = np.asarray(samples, dtype=np.float64)
    ac = x - np.mean(x)
    var = float(np.mean(ac * ac))
    rms = math.sqrt(var)
    crest = float(np.max(np.abs(ac)) / rms) if rms else 0.0
    kurtosis = float(np.mean(ac ** 4) / (var * var)) if var else 0.0

    n = 4096
    w = 0.5 - 0.5 * np.cos(2 * np.pi * np.arange(n) / n)
    norm = rate * float(np.sum(w * w))
    frames = []
    for start in range(0, len(x) - n + 1, n // 2):
        frame = (x[start:start + n] - np.mean(x[start:start + n])) * w
        spec = np.fft.rfft(frame)
        power = spec.real ** 2 + spec.imag ** 2
        power[1:-1] *= 2.0
        frames.append(power)
    psd = np.mean(frames, axis=0) / norm
    freqs = np.arange(len(psd)) * (rate / n)
    ac_psd, ac_freqs = psd[1:], freqs[1:]
    total = float(np.sum(ac_psd))
    if total > 0:
        b0 = float(np.sum(ac_psd[ac_freqs < 1000])) / total
        b1 = float(np.sum(ac_psd[(ac_freqs >= 1000) & (ac_freqs < 4000)])) / total
        b2 = float(np.sum(ac_psd[(ac_freqs >= 4000) & (ac_freqs < 10000)])) / total
        b3 = float(np.sum(ac_psd[ac_freqs >= 10000])) / total
    else:
        b0 = b1 = b2 = b3 = 0.0
    log10 = lambda v: math.log10(max(v, 1e-12))
    return [log10(rms), log10(crest), log10(kurtosis), b0, b1, b2, b3]


def fit_model(rows: list[dict], dims: list[int]) -> dict:
    x = np.array([[r['features'][d] for d in dims] for r in rows], dtype=np.float64)
    y = np.array([0 if r['stage'] == 0 else 1 for r in rows])
    means = np.mean(x, axis=0)
    stds = np.std(x, axis=0, ddof=0)
    z = (x - means) / np.where(stds == 0, 1.0, stds)
    return {
        'dims': dims,
        'means': means,
        'stds': stds,
        'c_base': np.mean(z[y == 0], axis=0),
        'c_flag': np.mean(z[y == 1], axis=0),
    }


def predict(model: dict, features: list[float]) -> tuple[str, float]:
    margin = 0.0
    for i, d in enumerate(model['dims']):
        if model['stds'][i] != 0:
            z = (features[d] - model['means'][i]) / model['stds'][i]
            b, f = model['c_base'][i], model['c_flag'][i]
            margin += float((f - b) * ((z - b) + (z - f)))
    return ('flag' if margin > 0 else 'baseline'), margin


def score(rows: list[dict], key: str) -> dict:
    tp = sum(1 for r in rows if r['actual'] == 'flag' and r[key] == 'flag')
    fn = sum(1 for r in rows if r['actual'] == 'flag' and r[key] == 'baseline')
    tn = sum(1 for r in rows if r['actual'] == 'baseline' and r[key] == 'baseline')
    fp = sum(1 for r in rows if r['actual'] == 'baseline' and r[key] == 'flag')
    sens = tp / (tp + fn)
    spec = tn / (tn + fp)
    return {
        'balancedAccuracy': (sens + spec) / 2,
        'sensitivity': sens,
        'specificity': spec,
        'tp': tp, 'fn': fn, 'tn': tn, 'fp': fp, 'total': len(rows),
    }


def main() -> None:
    if not ARCHIVE.exists():
        raise FileNotFoundError(f'Missing {ARCHIVE}; run prepare_clips.py --download first')
    rows = []
    with np.load(ARCHIVE, allow_pickle=False) as src:
        signals = src['signals']
        families = src['fault_type']
        bearings = src['bearing_id']
        stages = src['severity']
        rate = int(src['fs'].item())
        for i in range(len(signals)):
            bearing = int(bearings[i])
            family = str(families[i])
            stage = int(stages[i])
            rec_id = f'{CODES[family]}-{bearing}-{stage}'
            actual = 'baseline' if stage == 0 else 'flag'
            for w_idx, start in enumerate(WINDOW_STARTS):
                clip = np.asarray(signals[i, start:start + CLIP_LEN], dtype='<f4')
                rows.append({
                    'id': rec_id,
                    'bearing': bearing,
                    'stage': stage,
                    'family': family,
                    'actual': actual,
                    'windowIndex': w_idx,
                    'startSample': start,
                    'features': analyze_numpy(clip, rate),
                })

    # Leave-one-bearing-out: all 5 windows of held-out bearing excluded from training
    folds_7, folds_rms = {}, {}
    for b in range(1, 21):
        train = [r for r in rows if r['bearing'] != b]
        folds_7[b] = fit_model(train, list(range(7)))
        folds_rms[b] = fit_model(train, [0])

    for r in rows:
        p7, m7 = predict(folds_7[r['bearing']], r['features'])
        pr, mr = predict(folds_rms[r['bearing']], r['features'])
        r['pred_7'], r['margin_7'] = p7, m7
        r['pred_rms'], r['margin_rms'] = pr, mr

    # Group by recording (60 recordings, 5 windows each)
    by_rec: dict[str, list[dict]] = {}
    for r in rows:
        by_rec.setdefault(r['id'], []).append(r)

    sensitive_7, sensitive_rms = [], []
    for rec_id, grp in sorted(by_rec.items(), key=lambda kv: (kv[1][0]['bearing'], kv[1][0]['stage'])):
        preds_7 = [g['pred_7'] for g in grp]
        preds_rms = [g['pred_rms'] for g in grp]
        if len(set(preds_7)) > 1:
            sensitive_7.append({
                'id': rec_id,
                'bearing': grp[0]['bearing'],
                'stage': grp[0]['stage'],
                'actual': grp[0]['actual'],
                'flagCount': preds_7.count('flag'),
                'baselineCount': preds_7.count('baseline'),
                'preds': preds_7,
                'marginRange': [min(g['margin_7'] for g in grp), max(g['margin_7'] for g in grp)],
            })
        if len(set(preds_rms)) > 1:
            sensitive_rms.append({
                'id': rec_id,
                'bearing': grp[0]['bearing'],
                'stage': grp[0]['stage'],
                'actual': grp[0]['actual'],
                'flagCount': preds_rms.count('flag'),
                'baselineCount': preds_rms.count('baseline'),
                'preds': preds_rms,
                'marginRange': [min(g['margin_rms'] for g in grp), max(g['margin_rms'] for g in grp)],
            })

    summary = {
        'counts': {'bearings': 20, 'recordings': 60, 'windowsPerRecording': len(WINDOW_STARTS), 'totalWindows': len(rows)},
        'windowStarts': WINDOW_STARTS,
        'clipLength': CLIP_LEN,
        'windowMetrics_7feat': score(rows, 'pred_7'),
        'windowMetrics_rms': score(rows, 'pred_rms'),
        'recordingSensitivity_7feat': {
            'sensitiveRecordings': len(sensitive_7),
            'totalRecordings': len(by_rec),
            'sensitiveBearings': len({s['bearing'] for s in sensitive_7}),
            'totalBearings': 20,
            'recordings': sensitive_7,
        },
        'recordingSensitivity_rms': {
            'sensitiveRecordings': len(sensitive_rms),
            'totalRecordings': len(by_rec),
            'sensitiveBearings': len({s['bearing'] for s in sensitive_rms}),
            'totalBearings': 20,
            'recordings': sensitive_rms,
        },
    }
    out_path = ROOT / 'data' / 'window_sensitivity.json'
    out_path.write_text(json.dumps(summary, indent=2) + '\n', encoding='utf-8')
    print(json.dumps(summary, indent=2))


if __name__ == '__main__':
    main()
