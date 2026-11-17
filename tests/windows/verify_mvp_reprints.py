"""Inspect existing Windows PDF bytes with Poppler; never generates replacement PDFs."""
from pathlib import Path
import hashlib
import json
import re
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pdf_tools import output as pdf_output, reader_name

root = Path(sys.argv[1])
native_report = json.loads((root / 'results.json').read_text(encoding='utf-8-sig'))
source = native_report['sourceRevision']
assert source != 'unrecorded'
results = []
for label, total, balance in [('revision-1', '105.00', '105.00'), ('cancelled', '126.00', '126.00')]:
    path = root / f'windows-native-{label}-A5.pdf'
    metadata = json.loads(path.with_suffix('.json').read_text(encoding='utf-8-sig'))
    text = pdf_output('pdftotext', '-layout', str(path), '-')
    info = pdf_output('pdfinfo', str(path))
    assert metadata['invoiceNumber'] in text
    assert all(name in text for name in metadata['expected']['itemNames'])
    assert re.search(r'Grand total\s+₹' + re.escape(total) + r'\b', text), (path, 'total')
    balance_label = 'Original balance' if label == 'cancelled' else 'Balance due'
    assert re.search(balance_label + r'\s+₹' + re.escape(balance) + r'\b', text), (path, 'balance')
    assert '(A5)' in info
    assert 'Billing workspace' not in text and 'Back to Latest Invoice' not in text
    cancelled_title = re.search(r'\bC\s*A\s*N\s*C\s*E\s*L\s*L\s*E\s*D\s+I\s*N\s*V\s*O\s*I\s*C\s*E\b', text)
    if label == 'revision-1':
        assert '₹126.00' not in text and not cancelled_title
    else:
        assert cancelled_title and 'no amount is due' in text and 'Revision 3' in text
        assert 'Balance due' not in text
    results.append({'file': path.name, 'sourceRevision': source, 'route': metadata['route'], 'status': 'PASS', 'totalPaise': metadata['expected']['totalPaise'], 'balancePaise': metadata['expected']['balancePaise'], 'sha256': hashlib.sha256(path.read_bytes()).hexdigest()})
# The quick-create PDFs come from the actual native saved invoice. Check its
# exact Rust-authoritative figures and paper geometry without regenerating it.
# Native DOM assertions preserve complete Unicode labels; physical glyph output
# remains the existing owner-font/printer acceptance gate.
for paper in ['A5']:
    path = root / f'windows-native-quick-create-{paper}.pdf'
    metadata = json.loads(path.with_suffix('.json').read_text(encoding='utf-8-sig'))
    text = pdf_output('pdftotext', '-layout', str(path), '-')
    info = pdf_output('pdfinfo', str(path))
    assert metadata['invoiceNumber'] in text
    assert metadata['lineCount'] == 3
    assert metadata['expected']['totalPaise'] == '75099'
    assert metadata['expected']['receivedPaise'] == '1000'
    assert metadata['expected']['balancePaise'] == '74099'
    assert re.search(r'Grand total\s+₹750\.99\b', text), (path, 'total')
    assert re.search(r'Received\s+₹10\.00\b', text), (path, 'received')
    assert re.search(r'Balance due\s+₹740\.99\b', text), (path, 'balance')
    assert 'Synthetic Quick Item' in text
    assert f'({paper})' in info
    assert 'Billing workspace' not in text and 'Alt+N' not in text
    results.append({'file': path.name, 'sourceRevision': source, 'route': metadata['route'], 'status': 'PASS', 'totalPaise': '75099', 'receivedPaise': '1000', 'balancePaise': '74099', 'sha256': hashlib.sha256(path.read_bytes()).hexdigest()})
output = {
    'sourceRevision': source,
    'method': reader_name() + '; existing native Windows bytes, no PDF regenerated',
    'results': results,
    'nativeSummary': native_report['summary'],
    'environment': native_report['environment'],
    'normalCloseExits': native_report.get('normalCloseExits', []),
    'limitations': native_report['limitations'],
    'csvExports': [check['details']['csvExport'] for check in native_report['checks'] if 'csvExport' in check.get('details', {})],
    'entryScrollCases': [check['details'] for check in native_report['checks'] if check['name'].startswith('Native 1/6/8/15/40-row') and 'details' in check],
    'quickCreateCases': [check['details'] for check in native_report['checks'] if check['name'].startswith('Issue 3 native quick-create') and 'details' in check],
    'partyCityCases': [check['details'] for check in native_report['checks'] if check['name'].startswith('Issue 7 native City') and 'details' in check],
}
(root / 'mvp-reprint-verification.json').write_text(json.dumps(output, indent=2) + '\n')
print(json.dumps(output, indent=2))
