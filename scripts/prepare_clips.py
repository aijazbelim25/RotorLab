"""Rebuild the exact excerpt library; only the optional source rebuild needs numpy."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import urllib.request
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
URL = 'https://data.brainchip.com/dataset-mirror/uored_vafcls/uored_vafcls_42khz_60rec.npz'
DIGEST = '4ba82c0c36a38fb2afc1428c46a84264093da8c6084d4e471dbf00c9679c9c98'
START, SIZE = 84000, 16384
CODES = {'Healthy': 'H', 'Outer': 'O', 'Inner': 'I', 'Ball': 'B', 'Cage': 'C'}

def extract_one(signal, bearing, family, stage, rpm, rate, *, start=START, size=SIZE):
    if not 0 <= start < start+size <= len(signal): raise ValueError('Excerpt outside source array')
    if family not in CODES or stage not in (0, 1, 2) or (family == 'Healthy') != (stage == 0):
        raise ValueError('Unexpected source label')
    clip = np.asarray(signal[start:start+size], dtype='<f4')
    if not np.isfinite(clip).all(): raise ValueError('Nonfinite real recording')
    meta = dict(id=f'{CODES[family]}-{bearing}-{stage}', bearing=int(bearing), family=family, stage=int(stage),
                rpm=int(rpm), rate=int(rate), startSample=int(start), sampleCount=int(size))
    return meta, clip.tobytes()

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--archive', type=Path, required=True, help='Local source NPZ or destination with --download')
    parser.add_argument('--download', action='store_true', help='Download the source only if the specified path is absent')
    args = parser.parse_args()
    if args.download and not args.archive.exists():
        args.archive.parent.mkdir(parents=True, exist_ok=True)
        partial = args.archive.with_name(args.archive.name+'.part')
        with urllib.request.urlopen(URL, timeout=120) as response, partial.open('wb') as dest:
            while chunk := response.read(1024*1024): dest.write(chunk)
        with partial.open('rb') as f:
            if hashlib.file_digest(f,'sha256').hexdigest() != DIGEST: raise ValueError('Source download checksum mismatch')
        partial.replace(args.archive)
    with args.archive.open('rb') as f:
        if hashlib.file_digest(f,'sha256').hexdigest() != DIGEST: raise ValueError('Source archive checksum mismatch')
    rows = []
    with np.load(args.archive, allow_pickle=False) as src:
        signal, family, bearing, stages, rpm = (src[k] for k in ('signals','fault_type','bearing_id','severity','rpm'))
        rate = int(src['fs'].item())
        if signal.shape != (60,420000) or rate != 42000: raise ValueError('Unexpected source dimensions')
        for i in range(len(signal)):
            meta,bits = extract_one(signal[i], int(bearing[i]), str(family[i]), int(stages[i]), int(rpm[i]), rate)
            meta['data'] = base64.b64encode(bits).decode('ascii'); rows.append(meta)
    rows.sort(key=lambda r:(r['bearing'],r['stage']))
    if [(r['bearing'],r['stage']) for r in rows] != [(i,j) for i in range(1,21) for j in range(3)]:
        raise ValueError('Unexpected bearing/stage coverage')
    library = dict(schema=1, encoding='float32-le/base64', sourceSHA256=DIGEST, records=rows)
    dst=ROOT/'data'/'library.json'; dst.parent.mkdir(exist_ok=True)
    dst.write_text(json.dumps(library,separators=(',',':'))+'\n',encoding='utf-8')
    print(f'{len(rows)} recordings; {SIZE:,} original samples each; {dst.stat().st_size:,} JSON bytes.')

if __name__=='__main__': main()
