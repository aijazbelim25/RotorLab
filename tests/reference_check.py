"""Independent NumPy oracle for all bundled features, splits, scores and margins.
Run after the Node rebuild: python tests/reference_check.py (Python 3.11+, numpy).
"""
import base64, json
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
load = lambda name: json.loads((ROOT/'data'/name).read_text(encoding='utf-8'))

def reference_features(record):
    x=np.frombuffer(base64.b64decode(record['data'],validate=True),dtype='<f4').astype(np.float64)
    ac=x-x.mean(); n=4096; w=np.hanning(n+1)[:-1]
    frames=np.lib.stride_tricks.sliding_window_view(x,n)[::n//2]; frames=frames-frames.mean(axis=1)[:,None]
    power=np.mean(np.abs(np.fft.rfft(frames*w,axis=1))**2,axis=0);power[1:-1]*=2;power[0]=0
    bins=np.fft.rfftfreq(n,d=1/record['rate']);bands=[power[(bins>=lo)&(bins<hi)].sum()/power.sum() for lo,hi in [(0,1000),(1000,4000),(4000,10000),(10000,np.inf)]]
    variance=np.mean(ac**2);rms=np.sqrt(variance)
    return np.r_[np.log10([rms,np.max(np.abs(ac))/rms,(ac**4).mean()/variance**2]),bands]

def main():
    lib=load('library.json')['records']; features=load('features.json'); bench=load('benchmark.json'); rows=bench['rows']
    assert len(lib)==len(features)==len(rows)==60
    ids=[r['id'] for r in lib]; feat={r['id']:r for r in features}; predicted={r['id']:r for r in rows}; assert set(ids)==set(feat)==set(predicted)
    X=np.array([reference_features(r) for r in lib]);np.testing.assert_allclose(X,[feat[i]['features'] for i in ids],rtol=1e-9,atol=1e-10)
    groups=np.array([r['bearing'] for r in lib]);y=np.array([r['stage']>0 for r in lib]); assert len(set(groups))==20
    for indices,field in [(list(range(7)),'metrics'),([0],'baseline')]:
        decisions=np.zeros_like(y); margins=np.zeros(len(y));
        for group in np.unique(groups):
            train=groups!=group; test=~train;assert train.sum()==57 and test.sum()==3
            a=X[:,indices];z=(a-a[train].mean(axis=0))/a[train].std(axis=0)
            d=[((z[test]-z[train & (y==label)].mean(axis=0))**2).sum(axis=1) for label in [False,True]]
            margins[test]=d[0]-d[1];decisions[test]=margins[test]>0
        key='predicted' if field=='metrics' else 'baselinePredicted'; mkey='margin' if field=='metrics' else 'baselineMargin'
        assert decisions.tolist()==[predicted[i][key]=='flag' for i in ids]; np.testing.assert_allclose(margins,[predicted[i][mkey] for i in ids],rtol=1e-8,atol=1e-8)
        tp=int((y & decisions).sum());tn=int((~y & ~decisions).sum());fp=int((~y & decisions).sum());fn=int((y & ~decisions).sum()); m=bench[field]
        assert (tp,tn,fp,fn)==(m['tp'],m['tn'],m['fp'],m['fn']);ba=(tp/(tp+fn)+tn/(tn+fp))/2;np.testing.assert_allclose(ba,m['balancedAccuracy']); print(f'{field}: {ba:.1%} balanced accuracy; TP={tp}, TN={tn}, FP={fp}, FN={fn}')
    print('Independent NumPy FFT and grouped classification agree on 60 feature vectors and both sets of 60 decisions/margins.')

if __name__=='__main__': main()
