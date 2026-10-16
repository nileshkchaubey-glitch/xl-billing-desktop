"""Inspect existing Windows PDF bytes with Poppler; never generates replacement PDFs."""
from pathlib import Path
import hashlib
import json
import re
import subprocess
import sys

root = Path(sys.argv[1])
native_report = json.loads((root / 'results.json').read_text(encoding='utf-8-sig'))
source = native_report['sourceRevision']
assert source != 'unrecorded'
results = []
for label, total, balance in [('revision-1', '105.00', '105.00'), ('cancelled', '126.00', '126.00')]:
    path = root / f'windows-native-{label}-A4.pdf'
    metadata = json.loads(path.with_suffix('.json').read_text(encoding='utf-8-sig'))
    text = subprocess.check_output(['pdftotext', '-layout', str(path), '-'], text=True)
    info = subprocess.check_output(['pdfinfo', str(path)], text=True)
    assert metadata['invoiceNumber'] in text
    assert all(name in text for name in metadata['expected']['itemNames'])
    assert re.search(r'Grand total\s+₹' + re.escape(total) + r'\b', text), (path, 'total')
    balance_label = 'Original balance' if label == 'cancelled' else 'Balance due'
    assert re.search(balance_label + r'\s+₹' + re.escape(balance) + r'\b', text), (path, 'balance')
    assert '(A4)' in info
    assert 'Billing workspace' not in text and 'Return to latest revision' not in text
    if label == 'revision-1':
        assert '₹126.00' not in text and 'CANCELLED INVOICE' not in text
    else:
        assert 'CANCELLED INVOICE' in text and 'no amount is due' in text and 'Revision 3' in text
        assert 'Balance due' not in text
    results.append({'file': path.name, 'sourceRevision': source, 'route': metadata['route'], 'status': 'PASS', 'totalPaise': metadata['expected']['totalPaise'], 'balancePaise': metadata['expected']['balancePaise'], 'sha256': hashlib.sha256(path.read_bytes()).hexdigest()})
output = {
    'sourceRevision': source,
    'method': 'Poppler inspection of downloaded native Windows bytes; no PDF regenerated',
    'results': results,
    'nativeSummary': native_report['summary'],
    'environment': native_report['environment'],
    'normalCloseExits': native_report.get('normalCloseExits', []),
    'limitations': native_report['limitations'],
    'csvExports': [check['details']['csvExport'] for check in native_report['checks'] if 'csvExport' in check.get('details', {})],
    'entryScrollCases': [check['details'] for check in native_report['checks'] if check['name'].startswith('Native 3/7/41-row') and 'details' in check],
    'partyCityCases': [check['details'] for check in native_report['checks'] if check['name'].startswith('Issue 7 native City') and 'details' in check],
}
(root / 'mvp-reprint-verification.json').write_text(json.dumps(output, indent=2) + '\n')
print(json.dumps(output, indent=2))
