"""Read-only, focused check of the fictional unified-import native PDF.

Usage: bundled-python tests/windows/verify_unified_pdf_evidence.py <native-evidence>
Does not launch an app, change a PDF, or access any database.
"""
import hashlib
import json
from pathlib import Path
import re
import sys

import pdfplumber


def main():
    directory = Path(sys.argv[1])
    path = directory / "windows-native-imported-history-A4.pdf"
    metadata = json.loads(path.with_suffix(".json").read_text(encoding="utf-8"))
    native = json.loads((directory / "results.json").read_text(encoding="utf-8"))
    assert native["environment"]["platform"] == "win32"
    assert metadata["invoiceNumber"] == "LEGACY-ACTIVE-1"
    assert metadata["expected"] == {
        "totalPaise": "1000000", "receivedPaise": "300000", "balancePaise": "600000",
        "itemNames": ["Synthetic saved orphan Item"],
    }
    with pdfplumber.open(path) as document:
        assert len(document.pages) == 1, "Imported one-line A4 must fit one page"
        page = document.pages[0]
        assert abs(page.width - 210 * 72 / 25.4) < 1
        assert abs(page.height - 297 * 72 / 25.4) < 1
        text = re.sub(r"\s+", " ", page.extract_text() or "")
        assert text.count("Synthetic saved orphan Item") == 1
        assert "LEGACY-ACTIVE-1" in text and "09/10/2026" in text
        assert "Imported" in text and "Unresolved Item" in text
        for label, amount in [
            ("Grand total", "₹10,000.00"),
            ("Source paid at export (cash + adjustments)", "₹4,000.00"),
            ("Source balance at export", "₹6,000.00"),
            ("Cash received", "₹3,000.00"),
            ("Settlement discount (non-cash)", "₹1,000.00"),
            ("Balance due", "₹6,000.00"),
        ]:
            assert f"{label} {amount}" in text, f"Printed {label} must be {amount}"
        for chrome in ["Billing workspace", "Back to Sales", "Amend invoice", "Cancel invoice", "Print invoice"]:
            assert chrome not in text, f"Application chrome leaked into PDF: {chrome}"
        words = page.extract_words()
        margin = 10 * 72 / 25.4 - 2
        bounds = {"left": min(w["x0"] for w in words), "right": max(w["x1"] for w in words),
                  "top": min(w["top"] for w in words), "bottom": max(w["bottom"] for w in words)}
        assert bounds["left"] >= margin and bounds["top"] >= margin
        assert bounds["right"] <= page.width - margin and bounds["bottom"] <= page.height - margin
        image = directory / "imported-history-A4-render.png"
        page.to_image(resolution=120).save(image)
    result = {"status": "PASS", "sourceRevision": native["sourceRevision"], "file": str(path),
              "sha256": hashlib.sha256(path.read_bytes()).hexdigest(), "pages": 1,
              "reader": f"pdfplumber {pdfplumber.__version__}; PDFium rendering", "textBoundsPt": bounds,
              "cashSeparateFromNonCash": True, "sourceSnapshotsPreserved": True, "render": str(image),
              "limitations": "Does not verify physical printers or system print dialogs."}
    (directory / "unified-pdf-verification.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result))


if __name__ == "__main__":
    main()
