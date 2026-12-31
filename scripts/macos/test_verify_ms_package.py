"""Pure fixture tests: pkgutil/Office/installer не запускаются."""
import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('verify_ms_package', Path(__file__).with_name('verify-ms-package.py'))
gate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gate)


class PayloadGateTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.payload, self.installed = self.root / 'payload', self.root / 'installed'
        self.payload.mkdir(); self.installed.mkdir()
        for root in (self.payload, self.installed):
            (root / 'manifest.xml').write_bytes(b'literal manifest')

    def test_match_and_literal_tamper_missing(self):
        self.assertEqual(gate.compare_payload(self.payload, self.installed)['identity'], 'MATCH')
        (self.installed / 'manifest.xml').write_bytes(b'changed')
        self.assertEqual(gate.compare_payload(self.payload, self.installed)['different'], ['manifest.xml'])
        (self.installed / 'manifest.xml').unlink()
        self.assertEqual(gate.compare_payload(self.payload, self.installed)['missing'], ['manifest.xml'])

    def test_private_key_never_reaches_hash_reader(self):
        for root in (self.payload, self.installed):
            (root / 'cert').mkdir()
            (root / gate.EXCLUDED).write_bytes(b'fake-key-do-not-read')
        real_digest = gate.digest
        def checked_digest(path):
            self.assertNotEqual(path.name, 'localhost.key')
            return real_digest(path)
        with patch.object(gate, 'digest', checked_digest):
            self.assertEqual(gate.compare_payload(self.payload, self.installed)['matched'], 1)

    def test_traversal_and_other_secrets_rejected(self):
        for name in ('../escape', '/absolute', 'folder\\escape', '.env', 'cert/other.key', 'token.json'):
            with self.subTest(name=name), self.assertRaises(ValueError):
                gate.public_path(name)
        self.assertFalse(gate.public_path(gate.EXCLUDED))
        (self.payload / 'other.pem').write_bytes(b'fake')
        with self.assertRaises(ValueError):
            gate.compare_payload(self.payload, self.installed)

    def test_symlink_in_public_or_private_payload_rejected(self):
        for name in ('alias', 'cert/localhost.key'):
            path = self.payload / name
            path.parent.mkdir(exist_ok=True)
            path.symlink_to(self.installed / 'manifest.xml')
            with self.assertRaises(ValueError):
                gate.compare_payload(self.payload, self.installed)
            path.unlink()

    def test_installed_file_and_directory_symlinks_rejected(self):
        (self.installed / 'manifest.xml').unlink()
        (self.installed / 'manifest.xml').symlink_to(self.payload / 'manifest.xml')
        with self.assertRaises(ValueError):
            gate.compare_payload(self.payload, self.installed)
        (self.installed / 'manifest.xml').unlink()
        (self.payload / 'sub').mkdir()
        (self.payload / 'sub' / 'asset').write_bytes(b'a')
        (self.installed / 'sub').symlink_to(self.payload / 'sub', target_is_directory=True)
        with self.assertRaises(ValueError):
            gate.compare_payload(self.payload, self.installed)

    def test_exact_package_identity_and_malformed_metadata(self):
        component = self.root / 'component'; component.mkdir()
        info = component / 'PackageInfo'
        for text in ('<broken', '<pkg-info identifier="wrong" version="10.1.0"/>',
                     '<pkg-info identifier="ru.slider-ai.diagram.ms-office" version="12.0.0"/>'):
            info.write_text(text)
            with self.assertRaises((ValueError, gate.ET.ParseError)):
                gate.package_payload(self.root)
        info.write_text('<pkg-info identifier="ru.slider-ai.diagram.ms-office" version="10.1.0"/>')
        self.assertEqual(gate.package_payload(self.root), component / 'Payload' / 'SliderDiagram')

    def test_signature_is_fail_closed(self):
        self.assertEqual(gate.signature_status(1, 'Status: invalid signature'), 'INVALID')
        self.assertEqual(gate.signature_status(0, 'Status: no signature'), 'UNSIGNED')
        self.assertEqual(gate.signature_status(0, 'unexpected'), 'UNKNOWN')
        apple = 'Status: signed by a developer certificate issued by Apple for distribution\nNotarization: trusted by the Apple notary service'
        self.assertEqual(gate.signature_status(0, apple), 'TRUSTED')
        self.assertEqual(gate.signature_status(1, apple), 'UNKNOWN')
        self.assertEqual(gate.signature_status(0, 'Status: signed by a certificate trusted by macOS'), 'TRUSTED')
        self.assertEqual(gate.signature_status(1, 'Status: signed by a certificate trusted by macOS'), 'UNKNOWN')


if __name__ == '__main__':
    unittest.main()
