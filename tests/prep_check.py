import unittest, sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
try:
    import prepare_clips as prep
except ModuleNotFoundError as error:
    if error.name != 'prepare_clips': raise
    prep=None

class ExcerptTest(unittest.TestCase):
    def test_id_and_excerpt_describe_the_same_original_samples(self):
        self.assertIsNotNone(prep,'missing deterministic excerpt converter')
        import numpy as np
        row=np.arange(40,dtype=np.float32)
        meta,raw=prep.extract_one(row, 7, 'Outer', 2, 1734, 10, start=5, size=8)
        self.assertEqual((meta['id'],meta['bearing'],meta['stage'],meta['startSample'],meta['sampleCount']),('O-7-2',7,2,5,8))
        np.testing.assert_array_equal(np.frombuffer(raw,dtype='<f4'),row[5:13]); self.assertEqual(meta['family'],'Outer')

if __name__=='__main__': unittest.main()
