"""Unit: квалификация evidence, не native E2E."""
import copy
import hashlib
import json
import tempfile
import unittest
import warnings
from pathlib import Path
from zipfile import ZipFile
from ms_cf.oracle import compare_snapshot, read_saved_model


class OracleTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.source = Path(self.temp.name) / 'source.xlsx'
        self.source.write_bytes('независимый источник'.encode('utf-8'))
        self.basis = {'chartId': 'owned', 'sourcePath': str(self.source), 'sourceSha256': hashlib.sha256(self.source.read_bytes()).hexdigest(), 'range': 'A1:B4', 'values': [5], 'zeroRows': 2, 'cells': [{'color': '#FF0000', 'mode': 'exact'}]}
        self.actual = {'readOnly': True, 'directUnchanged': True, 'chartId': 'owned', 'datasets': [{'values': [5], 'colors': ['#FF0000'], 'fromTable': True, 'gradient': False}, {'values': [0]}, {'values': [0]}], 'links': [{'path': str(self.source), 'range': 'A1:B4'}], 'primary': {'datasetIndex': 0, 'isSystem': False, 'visible': True, 'unique': True}, 'canvas': {'width': 100, 'height': 100, 'chartWidth': 100, 'chartHeight': 100}, 'samples': [{'index': 0, 'geometry': {'left': 0, 'right': 90, 'top': 0, 'bottom': 90}, 'pixels': [{'x': x, 'y': 50, 'rgba': [255, 0, 0, 255]} for x in [20, 30, 40]]}]}

    def test_pass_and_failure(self):
        self.assertEqual(compare_snapshot(self.actual, self.basis)['status'], 'PASS')
        self.actual['datasets'][0]['colors'] = ['#123456']
        self.assertEqual(compare_snapshot(self.actual, self.basis)['status'], 'FAIL')

    def test_guards(self):
        for mutate in [lambda a, b: a.update(chartId='other'), lambda a, b: b.update(sourceSha256='0' * 64), lambda a, b: a['links'][0].update(path='other'), lambda a, b: a['samples'][0]['pixels'][0].update(rgba=[255, 0, 0, 231]), lambda a, b: a['primary'].pop('visible'), lambda a, b: a['datasets'][1].update(values=[True]), lambda a, b: a['samples'][0]['geometry'].update(left=float('nan'))]:
            a, b = copy.deepcopy(self.actual), copy.deepcopy(self.basis)
            mutate(a, b)
            self.assertEqual(compare_snapshot(a, b)['status'], 'TEST_PRECONDITION')
        self.assertEqual(compare_snapshot({}, None)['status'], 'TEST_PRECONDITION')

    def test_quantization(self):
        self.actual['samples'][0]['pixels'][0]['rgba'] = [254, 0, 0, 255]
        self.assertEqual(compare_snapshot(self.actual, self.basis)['status'], 'FAIL')
        self.basis['cells'][0]['mode'] = 'quantization-review'
        self.assertEqual(compare_snapshot(self.actual, self.basis)['status'], 'QUANTIZATION_REVIEW')

    def test_zero(self):
        self.basis['values'] = [0]
        self.actual['datasets'][0]['values'] = [0]
        self.actual['samples'][0]['pixels'] = []
        self.actual['samples'][0]['geometry']['bottom'] = 0
        self.assertEqual(compare_snapshot(self.actual, self.basis)['status'], 'TEST_PRECONDITION')
        self.basis['cells'][0]['mode'] = 'model-only'
        self.assertEqual(compare_snapshot(self.actual, self.basis)['status'], 'PASS')

    def test_opc(self):
        file = Path(self.temp.name) / 'saved.pptx'
        model = {'id': 'owned', 'chartType': 'bar', 'datasets': []}
        from xml.sax.saxutils import quoteattr
        def xml(m):
            return '<root model=' + quoteattr(json.dumps(m)) + '/>'
        with ZipFile(file, 'w') as z:
            z.writestr('ppt/tags/tag1.xml', xml(model))
            z.writestr('ppt/slides/slide1.xml', xml(model))
        self.assertEqual(read_saved_model(file, 'owned'), model)
        with ZipFile(file, 'a') as z:
            z.writestr('ppt/tags/tag2.xml', xml({**model, 'datasets': [1]}))
        with self.assertRaises(ValueError):
            read_saved_model(file, 'owned')
        with warnings.catch_warnings():
            warnings.simplefilter('ignore')
            with ZipFile(file, 'a') as z:
                z.writestr('ppt/tags/tag1.xml', xml(model))
        with self.assertRaises(ValueError):
            read_saved_model(file, 'owned')


if __name__ == '__main__':
    unittest.main()
