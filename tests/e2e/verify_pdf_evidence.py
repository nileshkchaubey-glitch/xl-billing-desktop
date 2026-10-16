"""Independently inspect synthetic Chromium PDFs with Poppler (QA only)."""
from pathlib import Path
import hashlib
import json
import re
import subprocess
import os
import sys


def inspect(path: Path, line_count: int, paper: str, total: str, names: list[str]):
    text = subprocess.check_output(["pdftotext", "-layout", str(path), "-"], text=True)
    info = subprocess.check_output(["pdfinfo", str(path)], text=True)
    assert re.search(r"Grand total\s+" + re.escape(total), text), (path, "grand total")
    assert all(name in text for name in names), (path, "item names")
    if len(names) == 1:
        assert text.count(names[0]) == line_count, (path, "line count")
    assert "Billing workspace" not in text and "Keyboard help" not in text, (path, "app chrome")
    assert "Demo Traders" in text and "No GST calculated" in text, (path, "customer/scope")
    if path.name.startswith("keyboard-"):
        assert re.search(r"Received\s+₹50\.00", text), (path, "receipt")
        assert re.search(r"Balance due\s+₹950\.00", text), (path, "balance")
    page_size = re.search(r"^Page size:\s+(.+)", info, re.M)[1]
    assert f"({paper})" in page_size, (path, "paper size")
    return {
        "path": str(path), "lines": line_count, "paper": paper,
        "expectedTotal": total, "totalFound": True, "itemNamesFound": True,
        "pages": int(re.search(r"^Pages:\s+(\d+)", info, re.M)[1]),
        "pageSize": page_size, "applicationChromeAbsent": True,
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
    }


if __name__ == "__main__":
    root = Path(sys.argv[1] if len(sys.argv) > 1 else os.environ.get("XL_E2E_EVIDENCE", "artifacts/rapid-mvp/e2e"))
    results = []
    for count, expected in [(1, "₹105.00"), (5, "₹525.00"), (40, "₹4,200.00")]:
        for paper in ["A4", "A5"]:
            results.append(inspect(root / f"invoice-{count}-lines-{paper}.pdf", count, paper, expected, ["Demo Loose Biscuits"]))
    results.append(inspect(root / "keyboard-invoice-5-lines-A4.pdf", 5, "A4", "₹1,000.00", ["Demo Loose Biscuits", "Demo Parcel Biscuits", "Demo Rice", "Demo Oil", "Demo Soap"]))
    report = {"command": "python3 tests/e2e/verify_pdf_evidence.py", "platform": "Linux Chromium / Poppler; Windows printing is unverified", "results": results}
    (root / "pdf-verification.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n")
    for item in results:
        print(f"PASS {item['path']}: {item['lines']} lines, {item['expectedTotal']}, {item['pages']} page(s), {item['pageSize']}, no application chrome")
