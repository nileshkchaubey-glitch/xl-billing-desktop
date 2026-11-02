"""Verify existing owner artifact bytes, identity, and excluded acceptance features."""
import hashlib
import json
from pathlib import Path
import sys

root = Path(sys.argv[1])
source = sys.argv[2]
assert f'Source: {source}' in (root / 'BUILD.txt').read_text(encoding='utf-8-sig')
results = []
for line in (root / 'SHA256SUMS.txt').read_text(encoding='utf-8-sig').splitlines():
    expected, name = line.split(maxsplit=1)
    assert Path(name).name == name and name.endswith('.exe')
    data = (root / name).read_bytes()
    assert data[:2] == b'MZ'
    actual = hashlib.sha256(data).hexdigest()
    assert actual == expected, name
    if name == 'XL-Billing-MVP-Beta.exe':
        for forbidden in [b'acceptance_print_to_pdf', b'--remote-debugging-port=9222', b'/__test/command']:
            assert forbidden not in data, forbidden
    results.append({'file': name, 'bytes': len(data), 'sha256': actual, 'status': 'PASS'})
assert len(results) == 2 and any(r['file'] == 'XL-Billing-MVP-Beta.exe' for r in results)
report = {'sourceRevision': source, 'status': 'PASS', 'results': results}
(root / 'owner-verification.json').write_text(json.dumps(report, indent=2) + '\n')
print(json.dumps(report, indent=2))
