"""Inspect existing Windows native PDFs with independent readers.

Run with Poppler pdfinfo and either pdftotext or Python pdfplumber:
  python3 tests/windows/verify_pdf_evidence.py artifacts/windows-acceptance
This script never launches the application, touches a database, or generates PDFs.
"""

import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import xml.etree.ElementTree as ET
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pdf_tools import output as pdf_output, reader_name


def require(condition, explanation):
    if not condition:
        raise AssertionError(explanation)


def currency(paise):
    whole, fraction = divmod(int(paise), 100)
    digits = str(whole)
    if len(digits) > 3:
        groups = [digits[-3:]]
        digits = digits[:-3]
        while digits:
            groups.append(digits[-2:])
            digits = digits[:-2]
        digits = ",".join(reversed(groups))
    return f"₹{digits}.{fraction:02d}"


def command(*arguments):
    return pdf_output(*arguments)


def inspect(directory, count, paper):
    path = directory / f"windows-native-{count}-lines-{paper}.pdf"
    metadata = json.loads(path.with_suffix(".json").read_text(encoding="utf-8"))
    expected_total = {1: 10500, 5: 100000, 40: 800000}[count]
    expected_names = [f"Synthetic Item {number:02d}" for number in range(1, count + 1)]
    require(metadata["lineCount"] == count, "Metadata has wrong line count")
    require(metadata["paper"] == paper, "Metadata has wrong paper")
    require("Windows" in metadata["route"], "Export must identify Windows native route")
    require(metadata["expected"]["totalPaise"] == str(expected_total), "Metadata total differs from independent fixture")
    require(metadata["expected"]["receivedPaise"] == "5000", "Metadata receipt differs from independent fixture")
    require(metadata["expected"]["balancePaise"] == str(expected_total - 5000), "Metadata balance differs from independent fixture")
    require(metadata["expected"]["itemNames"] == expected_names, "Metadata item names differ from independent fixture")

    text = command("pdftotext", "-layout", str(path), "-")
    normalized = re.sub(r"\s+", " ", text)
    info = command("pdfinfo", str(path))
    require(metadata["invoiceNumber"] in normalized, "Invoice number missing")
    require("Windows QA Wholesale" in normalized, "Synthetic business missing")
    require("Windows QA" in normalized and "Synthetic" in normalized, "Synthetic customer missing")
    require(re.search(r"\bS\s*A\s*L\s*E\s+I\s*N\s*V\s*O\s*I\s*C\s*E\b", text), "Sale invoice title missing")
    require(not re.search(r"\b(?:GSTIN|CGST|SGST|IGST)\b|\bGST\s+TAX\s+INVOICE\b", text, re.I), "Unexpected GST claim")
    for name in expected_names:
        require(normalized.count(name) == 1, f"Expected exactly one complete {name}")
    require(len(re.findall(r"Synthetic Item \d{2}", normalized)) == count, "Unexpected or missing invoice lines")
    for label, value in [
        (r"Grand\s+total", expected_total),
        ("Received", 5000),
        (r"Balance\s+due", expected_total - 5000),
    ]:
        require(re.search(label + r"\s+" + re.escape(currency(value)), text), f"Printed {label} differs from independent fixture")
    for chrome in ["Billing workspace", "Keyboard help", "Back to Sales", "Print invoice", "Saved on this device"]:
        require(chrome not in normalized, f"Application chrome leaked into PDF: {chrome}")

    page_count = int(re.search(r"^Pages:\s+(\d+)", info, re.M)[1])
    if count < 40:
        require(page_count == 1, f"{count}-line {paper} should fit on one page")
    else:
        require(page_count > 1, "Forty-line synthetic invoice should paginate")
    item_pages = 0
    for number, page in enumerate(text.split("\f"), 1):
        if "Synthetic Item" in page:
            item_pages += 1
            require(re.search(r"Item\s*/\s*Description", page), f"Item page {number} has no repeated column heading")
            for heading in ["Packs", "Qty", "Unit", "Rate", "Amount"]:
                require(heading in page, f"Item page {number} is missing {heading} heading")

    bbox = ET.fromstring(command("pdftotext", "-bbox", str(path), "-"))
    page_nodes = bbox.findall(".//{*}page")
    require(len(page_nodes) == page_count, "PDF page count disagrees with text geometry")
    width_mm, height_mm = {"A4": (210, 297), "A5": (148, 210)}[paper]
    expected_width, expected_height = width_mm * 72 / 25.4, height_mm * 72 / 25.4
    bounds = []
    for number, page in enumerate(page_nodes, 1):
        width, height = float(page.attrib["width"]), float(page.attrib["height"])
        require(abs(width - expected_width) < 1 and abs(height - expected_height) < 1, f"Page {number} dimensions are not {paper} portrait: {width} × {height} pt")
        words = page.findall(".//{*}word")
        require(words, f"Page {number} is blank")
        extent = {
            "left": min(float(word.attrib["xMin"]) for word in words),
            "right": max(float(word.attrib["xMax"]) for word in words),
            "top": min(float(word.attrib["yMin"]) for word in words),
            "bottom": max(float(word.attrib["yMax"]) for word in words),
        }
        # Allow 2 pt for glyph bearings and renderer rounding around 10 mm margins.
        margin = 10 * 72 / 25.4 - 2
        require(extent["left"] >= margin and extent["top"] >= margin, f"Page {number} text exceeds left/top print margin: {extent}")
        require(extent["right"] <= width - margin and extent["bottom"] <= height - margin, f"Page {number} text exceeds right/bottom print margin: {extent}")
        bounds.append({"page": number, "widthPt": width, "heightPt": height, "textBoundsPt": extent})

    return {
        "status": "PASS", "file": path.name, "lines": count, "paper": paper,
        "route": metadata["route"], "pages": page_count,
        "pagesWithItemsAndColumnHeadings": item_pages,
        "grandTotal": currency(expected_total), "received": currency(5000),
        "balance": currency(expected_total - 5000),
        "allItemNamesExactlyOnce": True, "applicationChromeAbsent": True,
        "textWithinRequestedMargins": True, "pageGeometry": bounds,
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    args = parser.parse_args()
    for tool in ["pdfinfo"]:
        require(shutil.which(tool), f"Install verified Poppler tools: {tool} is missing")
    native_report = json.loads((args.directory / "results.json").read_text(encoding="utf-8"))
    require(native_report["environment"]["platform"] == "win32", "Source evidence is not Windows")
    require(native_report["environment"]["headless"] is False, "Source evidence must be actual GUI")
    report = {
        "sourceRevision": native_report["sourceRevision"],
        "requestedReviewBase": "b44fd75",
        "source": "Actual Windows native application PDF artifacts; independent inspection",
        "reader": reader_name(),
        "limitations": "Does not verify Microsoft Print to PDF dialogs, physical printer output, or installation.",
        "results": [],
    }
    for count in [1, 5, 40]:
        for paper in ["A5"]:
            try:
                result = inspect(args.directory, count, paper)
            except (AssertionError, OSError, KeyError, ValueError, ET.ParseError, subprocess.CalledProcessError) as error:
                result = {"status": "FAIL", "lines": count, "paper": paper, "error": str(error)}
            report["results"].append(result)
            print(f"{result['status']} Windows native {count}-line {paper}: {result.get('error', str(result.get('pages')) + ' page(s)')}")
    report["status"] = "PASS" if all(result["status"] == "PASS" for result in report["results"]) else "FAIL"
    (args.directory / "pdf-verification.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return 0 if report["status"] == "PASS" else 1


if __name__ == "__main__":
    sys.exit(main())
