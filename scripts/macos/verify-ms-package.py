"""Offline MS pkg identity gate; не устанавливает пакет и не меняет trust."""
import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import subprocess
import tempfile
import xml.etree.ElementTree as ET

IDENTIFIER = 'ru.slider-ai.diagram.ms-office'
VERSION = '10.1.0'
EXCLUDED = 'cert/localhost.key'


def public_path(name):
    p = PurePosixPath(name)
    if not name or p.is_absolute() or '..' in p.parts or '\\' in name:
        raise ValueError('Небезопасный путь payload')
    if name == EXCLUDED:
        return False
    if re.search(r'(^|/)(\.env(?:\..*)?|auth\.json|.*(?:secret|token|password).*|.*\.(?:key|pem))$', name, re.I):
        raise ValueError('Неожиданный секретный путь payload')
    return True


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def safe_tree(root):
    if root.is_symlink() or not root.is_dir():
        raise ValueError('Payload root должен быть обычным каталогом')
    paths = []
    for path in root.rglob('*'):
        name = path.relative_to(root).as_posix()
        if path.is_symlink():
            raise ValueError('Symlink payload запрещён')
        if path.is_file() and public_path(name):
            paths.append((name, path))
    if not paths:
        raise ValueError('Пустой public payload')
    return sorted(paths)


def compare_payload(payload, installed):
    files = safe_tree(payload)
    if installed.is_symlink():
        raise ValueError('Symlink installed root запрещён')
    matched, missing, different = [], [], []
    for name, original in files:
        target = installed / name
        cursor = installed
        for part in PurePosixPath(name).parts:
            cursor = cursor / part
            if cursor.is_symlink():
                raise ValueError('Symlink installed path запрещён')
        if not target.is_file():
            missing.append(name)
        elif digest(original) != digest(target):
            different.append(name)
        else:
            matched.append(name)
    return {'identity': 'MATCH' if not missing and not different else 'MISMATCH',
            'publicFiles': len(files), 'matched': len(matched), 'missing': missing,
            'different': different, 'excluded': [EXCLUDED]}


def package_payload(expanded):
    infos = list(expanded.rglob('PackageInfo'))
    if len(infos) != 1 or infos[0].is_symlink():
        raise ValueError('Ожидался один обычный PackageInfo')
    info = ET.parse(infos[0]).getroot()
    if info.tag != 'pkg-info' or info.get('identifier') != IDENTIFIER or info.get('version') != VERSION:
        raise ValueError('Неверный MS package identifier/version')
    return infos[0].parent / 'Payload' / 'SliderDiagram'


def signature_status(returncode, output):
    if returncode == 0 and (re.search(r'Status:\s+signed by a certificate trusted', output, re.I) or
                            (re.search(r'Status:\s+signed by a developer certificate issued by Apple for distribution', output, re.I) and
                             re.search(r'Notarization:\s+trusted by the Apple notary service', output, re.I))):
        return 'TRUSTED'
    if re.search(r'invalid signature', output, re.I):
        return 'INVALID'
    if re.search(r'no signature|unsigned', output, re.I):
        return 'UNSIGNED'
    return 'UNKNOWN'


def run_gate(package, installed, execution_context="unspecified"):
    if package.is_symlink() or not package.is_file():
        raise ValueError('Ожидался обычный pkg файл')
    report = {'schemaVersion': 1, 'sourceTask': 28554, 'packageIdentifier': IDENTIFIER,
              'packageVersion': VERSION, 'packageSha256': digest(package),
              'executionContext': execution_context,
              'qualification': 'Offline identity/signature only; registration/runtime NOT_TESTED'}
    signature = subprocess.run(['/usr/sbin/pkgutil', '--check-signature', str(package)],
                               capture_output=True, text=True, check=False)
    report['signature'] = signature_status(signature.returncode, signature.stdout + signature.stderr)
    report['signatureCheckExitCode'] = signature.returncode
    report['signatureStdout'] = signature.stdout
    report['signatureStderr'] = signature.stderr
    with tempfile.TemporaryDirectory(prefix='slider-ms-verify-') as temporary:
        expanded = Path(temporary) / 'expanded'
        subprocess.run(['/usr/sbin/pkgutil', '--expand-full', str(package), str(expanded)],
                       capture_output=True, check=True)
        report.update(compare_payload(package_payload(expanded), installed))
    report['gate'] = ('BLOCKED_IDENTITY' if report['identity'] != 'MATCH' else
                      'BLOCKED_SIGNATURE' if report['signature'] != 'TRUSTED' else 'OFFLINE_MATCH')
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('package', type=Path)
    parser.add_argument('--installed-root', type=Path, default=Path('/Applications/SliderDiagram'))
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--execution-context', choices=('sandbox', 'approved-read-only', 'unspecified'), default='unspecified')
    args = parser.parse_args()
    try:
        report = run_gate(args.package.absolute(), args.installed_root.absolute(), args.execution_context)
    except (ValueError, OSError, ET.ParseError, subprocess.SubprocessError) as error:
        report = {'schemaVersion': 1, 'gate': 'BLOCKED_INPUT', 'errorType': type(error).__name__,
                  'qualification': 'Registration/runtime NOT_TESTED'}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({key: report.get(key) for key in ('gate', 'identity', 'signature', 'matched')}))
    return 0 if report['gate'] == 'OFFLINE_MATCH' else 1


if __name__ == '__main__':
    raise SystemExit(main())
