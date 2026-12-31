"""Read-only MS manifest/service gate: normal TLS, no server lifecycle changes."""
import argparse
import hashlib
import json
from pathlib import Path
import plistlib
import subprocess
from urllib.parse import urlsplit, unquote
import xml.etree.ElementTree as ET

RESOURCE_TAGS = {'SourceLocation', 'IconUrl', 'HighResolutionIconUrl', 'Image', 'Url'}


def resources(manifest):
    root = ET.fromstring(manifest)
    if root.tag.rsplit('}', 1)[-1] != 'OfficeApp':
        raise ValueError('Expected OfficeApp manifest')
    result = set()
    for element in root.iter():
        if element.tag.rsplit('}', 1)[-1] not in RESOURCE_TAGS:
            continue
        for source in [element, *list(element)]:
            attribute = 'DefaultValue' if source is element else 'Value'
            url = source.get(attribute)
            if url is None:
                continue
            parsed = urlsplit(url)
            if (parsed.scheme != 'https' or parsed.hostname != 'localhost' or parsed.port != 49252
                    or parsed.username is not None or parsed.password is not None
                    or parsed.query or parsed.fragment or '\\' in url
                    or '..' in unquote(parsed.path).split('/')):
                raise ValueError('Manifest resource outside allowed local HTTPS origin')
            result.add(url)
    if not result:
        raise ValueError('Manifest contains no resources')
    return sorted(result)


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def service_identity(original, launch_agent):
    with launch_agent.open('rb') as stream:
        plist = plistlib.load(stream)
    arguments = plist.get('ProgramArguments')
    if not isinstance(arguments, list) or not arguments or not isinstance(arguments[0], str):
        raise ValueError('Missing LaunchAgent ProgramArguments[0]')
    active = Path(arguments[0])
    if not active.is_absolute():
        raise ValueError('Active executable path must be absolute')
    original_hash, active_hash = digest(original), digest(active)
    release = original.absolute() == active.absolute() and original_hash == active_hash
    return {'classification': 'RELEASE_PATH' if release else 'DIAGNOSTIC_SERVICE',
            'originalPath': str(original), 'activePath': str(active),
            'originalSha256': original_hash, 'activeSha256': active_hash,
            'qualification': 'LaunchAgent configured executable; live process ownership not attested'}


def response_result(returncode, stdout):
    if returncode != 0:
        return {'result': 'TRANSPORT_OR_TLS_ERROR', 'curlExitCode': returncode}
    try:
        value = json.loads(stdout)
        status, size, tls = value['status'], value['bytes'], value['tlsVerifyResult']
        if (isinstance(status, bool) or not isinstance(status, int) or not 100 <= status <= 599
                or isinstance(size, bool) or not isinstance(size, (int, float)) or size < 0
                or isinstance(tls, bool) or not isinstance(tls, int)):
            raise ValueError('Malformed response metadata')
    except (ValueError, TypeError, KeyError):
        return {'result': 'MALFORMED_RESPONSE'}
    result = ('TLS_ERROR' if tls != 0 else 'HTTP_NON_200' if status != 200 else
              'EMPTY_RESPONSE' if size == 0 else 'AVAILABLE')
    return {'result': result, 'status': status, 'bytes': size, 'tlsVerifyResult': tls}


def fetch(url):
    response = subprocess.run(['/usr/bin/curl', '--disable', '--silent', '--show-error', '--noproxy', '*',
                               '--proto', '=https', '--max-time', '10', '--output', '/dev/null',
                               '--write-out', '{"status":%{http_code},"bytes":%{size_download},"tlsVerifyResult":%{ssl_verify_result}}',
                               url], capture_output=True, text=True, check=False)
    return response_result(response.returncode, response.stdout)


def probe(manifest, original, launch_agent, get=fetch):
    urls = resources(manifest.read_bytes())
    identity = service_identity(original, launch_agent)
    results = [{'url': url, **get(url)} for url in urls]
    blockers = []
    if identity['classification'] != 'RELEASE_PATH':
        blockers.append('DIAGNOSTIC_SERVICE')
    if any(item.get('result') != 'AVAILABLE' for item in results):
        blockers.append('MANIFEST_RESOURCES_UNAVAILABLE')
    return {'schemaVersion': 1, 'service': identity, 'resources': results, 'blockers': blockers,
            'gate': 'BLOCKED' if blockers else 'SERVICE_CONTRACT_AVAILABLE',
            'qualification': 'Read-only resources/configuration; Office registration/save/reopen NOT_TESTED'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--manifest', type=Path, default=Path('/Applications/SliderDiagram/manifest.xml'))
    parser.add_argument('--original-binary', type=Path, default=Path('/Applications/SliderDiagram/slider-diagram-macos'))
    parser.add_argument('--launch-agent', type=Path, default=Path.home() / 'Library/LaunchAgents/ru.slider-ai.diagrams.plist')
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    try:
        report = probe(args.manifest, args.original_binary, args.launch_agent)
    except (OSError, ValueError, ET.ParseError, plistlib.InvalidFileException, subprocess.SubprocessError) as error:
        report = {'schemaVersion': 1, 'gate': 'BLOCKED_INPUT', 'errorType': type(error).__name__,
                  'qualification': 'Office registration/runtime NOT_TESTED'}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({'gate': report['gate'], 'blockers': report.get('blockers', [])}))
    return 0 if report['gate'] == 'SERVICE_CONTRACT_AVAILABLE' else 1


if __name__ == '__main__':
    raise SystemExit(main())
