"""Pure tests: никаких HTTP/Office/server процессов."""
import importlib.util
import json
from pathlib import Path
import plistlib
import tempfile
import unittest
from unittest.mock import patch
from types import SimpleNamespace

spec = importlib.util.spec_from_file_location('probe_ms_service', Path(__file__).with_name('probe-ms-service.py'))
probe = importlib.util.module_from_spec(spec); spec.loader.exec_module(probe)


def manifest(url='https://localhost:49252/controls.html'):
    return f'<OfficeApp xmlns="urn:office" xmlns:bt="urn:basic"><SupportUrl DefaultValue="https://example.org/"/><DefaultSettings><SourceLocation DefaultValue="{url}"/></DefaultSettings><bt:Url DefaultValue="https://localhost:49252/commands.html"/></OfficeApp>'


class ServiceProbeTests(unittest.TestCase):
    def test_namespaces_and_unique_runtime_resources(self):
        self.assertEqual(probe.resources(manifest()), ['https://localhost:49252/commands.html', 'https://localhost:49252/controls.html'])
        xml = '<OfficeApp><IconUrl DefaultValue="https://localhost:49252/a"><Override Value="https://localhost:49252/b"/></IconUrl></OfficeApp>'
        self.assertEqual(len(probe.resources(xml)), 2)

    def test_off_origin_and_traversal_rejected_before_fetch(self):
        for url in ('http://localhost:49252/a', 'https://127.0.0.1:49252/a', 'https://localhost:49253/a',
                    'https://user@localhost:49252/a', 'https://evil.test/a',
                    'https://localhost:49252/%2e%2e/key', 'https://localhost:49252/a?x=1'):
            with self.subTest(url=url), self.assertRaises(ValueError):
                probe.resources(manifest(url))
        with self.assertRaises(ValueError):
            probe.resources('<OfficeApp><IconUrl><Override Value="https://evil.test/a"/></IconUrl></OfficeApp>')

    def test_http_404_tls_empty_and_malformed_responses(self):
        def response(status=200, size=2, tls=0):
            return json.dumps({'status': status, 'bytes': size, 'tlsVerifyResult': tls})
        self.assertEqual(probe.response_result(0, response())['result'], 'AVAILABLE')
        self.assertEqual(probe.response_result(0, response(404))['result'], 'HTTP_NON_200')
        self.assertEqual(probe.response_result(0, response(size=0))['result'], 'EMPTY_RESPONSE')
        self.assertEqual(probe.response_result(0, response(tls=60))['result'], 'TLS_ERROR')
        self.assertEqual(probe.response_result(60, '')['result'], 'TRANSPORT_OR_TLS_ERROR')
        for data in ('', '{}', 'not json', '[]', response(status=True), response(size=-1)):
            self.assertEqual(probe.response_result(0, data)['result'], 'MALFORMED_RESPONSE')

    def test_configured_diagnostic_service_blocks_even_when_resources_available(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp); original = root / 'original'; active = root / 'copy'
            original.write_bytes(b'vendor'); active.write_bytes(b'diagnostic')
            agent = root / 'agent.plist'; agent.write_bytes(plistlib.dumps({'ProgramArguments': [str(active)], 'EnvironmentVariables': {'ignored': 'not-reported'}}))
            m = root / 'manifest.xml'; m.write_text(manifest())
            report = probe.probe(m, original, agent, get=lambda _: {'result': 'AVAILABLE'})
            self.assertEqual(report['service']['classification'], 'DIAGNOSTIC_SERVICE')
            self.assertEqual(report['blockers'], ['DIAGNOSTIC_SERVICE'])
            self.assertNotIn('EnvironmentVariables', json.dumps(report))
            agent.write_bytes(plistlib.dumps({'ProgramArguments': [str(original)]}))
            report = probe.probe(m, original, agent, get=lambda _: {'result': 'HTTP_NON_200', 'status': 404})
            self.assertEqual(report['service']['classification'], 'RELEASE_PATH')
            self.assertEqual(report['blockers'], ['MANIFEST_RESOURCES_UNAVAILABLE'])

    def test_curl_uses_normal_tls_without_user_config_or_redirects(self):
        response = SimpleNamespace(returncode=0, stdout='{"status":200,"bytes":2,"tlsVerifyResult":0}')
        with patch.object(probe.subprocess, 'run', return_value=response) as run:
            self.assertEqual(probe.fetch('https://localhost:49252/a')['result'], 'AVAILABLE')
        arguments = run.call_args.args[0]
        self.assertEqual(arguments[:2], ['/usr/bin/curl', '--disable'])
        self.assertNotIn('--insecure', arguments)
        self.assertNotIn('-k', arguments)
        self.assertNotIn('--location', arguments)
        self.assertIn('/dev/null', arguments)

    def test_missing_and_malformed_inputs(self):
        for xml in ('<broken', '<notOfficeApp/>', '<OfficeApp/>'):
            with self.assertRaises((ValueError, probe.ET.ParseError)):
                probe.resources(xml)
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp); original = root / 'original'; original.write_bytes(b'x')
            agent = root / 'agent'; agent.write_bytes(plistlib.dumps({}))
            with self.assertRaises(ValueError):
                probe.service_identity(original, agent)
            agent.write_bytes(plistlib.dumps({'ProgramArguments': [str(root / 'missing')]}))
            with self.assertRaises(FileNotFoundError):
                probe.service_identity(original, agent)


if __name__ == '__main__':
    unittest.main()
