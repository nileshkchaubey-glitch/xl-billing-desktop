"""Independently inspect and render existing native PDFs; never generates PDFs.

Uses the existing PDF readers plus the bundled pypdfium2/Pillow for page PNGs.
Run after PRINT_FINAL_ONLY with the evidence directory. Add --a5-only for the
opt-in A5-only native selection; the default retains the A4+A5 reader contract.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import xml.etree.ElementTree as ET

import pypdfium2
import pdfplumber
from PIL import Image, ImageDraw

from verify_pdf_evidence import command, currency, inspect, require


def review(directory, a5_only=False):
    native = json.loads((directory / "results.json").read_text(encoding="utf-8"))
    require(native["environment"]["platform"] == "win32", "Expected Windows evidence")
    require(native["selection"] == "PRINT_FINAL_ONLY", "Expected focused native run")
    papers = ["A5"] if a5_only else ["A4", "A5"]
    standard = [inspect(directory, count, paper) for count in [1, 5, 40] for paper in papers]
    rendered = directory / "rendered"
    rendered.mkdir(exist_ok=True)
    results, thumbnails = [], []
    paths = sorted(directory.glob("windows-native-*.pdf"))
    labels = ["1-lines", "5-lines", "40-lines", "unicode-compatibility", "revision-1", "cancelled", "imported-issued", "imported-cancelled"]
    expected_paths = {f"windows-native-{label}-{paper}.pdf" for label in labels for paper in papers}
    require({path.name for path in paths} == expected_paths, f"Expected exactly {len(expected_paths)} {','.join(papers)} PDFs; found {[path.name for path in paths]}")
    for path in paths:
        metadata = json.loads(path.with_suffix(".json").read_text(encoding="utf-8"))
        require(metadata["paper"] in papers, "PDF paper is outside the selected acceptance scope")
        require("Windows" in metadata["route"], "Non-native PDF route")
        text = command("pdftotext", "-layout", str(path), "-")
        normalized = re.sub(r"\s+", " ", text)
        require(metadata["invoiceNumber"] in text, "Invoice number missing")
        require("\ufffd" not in text, "Replacement character in PDF")
        require("Thank you for your business." in normalized, "Footer missing")
        require("Authorised signature" in normalized, "Signature missing")
        for chrome in ["Billing workspace", "Keyboard help", "Back to Sales", "Print invoice", "Saved on this device", "Return to latest revision"]:
            require(chrome not in normalized, f"Application chrome leaked: {chrome}")
        expected = metadata["expected"]
        for label, key in [(r"Grand\s+total", "totalPaise"), ("Cash received" if "imported-" in path.name else "Received", "receivedPaise")]:
            require(re.search(label + r"\s+" + re.escape(currency(expected[key])), text), f"Wrong {label} in {path.name}")
        if "cancelled" in path.name:
            require("CANCELLED INVOICE" in normalized and "no amount is due" in normalized, "Cancelled warning absent")
            require("Balance due" not in normalized, "Cancelled invoice incorrectly demands payment")
            require("Active amount due" in normalized if "imported-" in path.name else "Original balance" in normalized, "Cancelled balance label absent")
        else:
            require(re.search(r"Balance\s+due\s+" + re.escape(currency(expected["balancePaise"])), text), "Wrong balance")
        if "revision-1" in path.name:
            require(expected["totalPaise"] == "10500", "Wrong historical amount")
            require("₹126.00" not in text and "CANCELLED INVOICE" not in normalized, "Latest revision leaked")
        if "imported-" in path.name:
            require("Imported" in normalized and "Historical amounts are preserved" in normalized, "Imported source wording missing")
            require("Unresolved Item" in normalized and "saved description" in normalized, "Unresolved saved line disclosure missing")
        if "unicode-compatibility" in path.name:
            require(expected["totalPaise"] == "525", "Wrong Unicode invoice amount")
            require("Compatibility" in normalized and "Synthetic note" in normalized, "Compatibility content missing")
        # Read geometry directly: complex-script font mappings can contain XML
        # control characters, which are invalid in the older -bbox adapter.
        # Do not discard glyphs or alter the PDF just to serialize that adapter.
        pages = []
        with pdfplumber.open(path) as document:
            for page in document.pages:
                node = ET.Element("page", width=str(page.width), height=str(page.height))
                for word in page.extract_words():
                    ET.SubElement(node, "word", xMin=str(word["x0"]), xMax=str(word["x1"]), yMin=str(word["top"]), yMax=str(word["bottom"]))
                pages.append(node)
        width_mm, height_mm = {"A4": (210, 297), "A5": (148, 210)}[metadata["paper"]]
        extents = []
        for index, page in enumerate(pages, 1):
            width, height = float(page.attrib["width"]), float(page.attrib["height"])
            require(abs(width - width_mm * 72 / 25.4) < 1 and abs(height - height_mm * 72 / 25.4) < 1, "Wrong paper dimensions")
            words = page.findall(".//{*}word")
            require(words, "Blank page")
            bounds = {"left": min(float(w.attrib["xMin"]) for w in words), "right": max(float(w.attrib["xMax"]) for w in words), "top": min(float(w.attrib["yMin"]) for w in words), "bottom": max(float(w.attrib["yMax"]) for w in words)}
            margin = 10 * 72 / 25.4 - 2
            require(bounds["left"] >= margin and bounds["top"] >= margin and bounds["right"] <= width - margin and bounds["bottom"] <= height - margin, f"Content exceeds margins: {path.name} page {index} {bounds}")
            extents.append(bounds)
        pdf = pypdfium2.PdfDocument(str(path))
        require(len(pdf) == len(pages), "Independent render page count disagrees")
        for index in range(len(pdf)):
            page = pdf[index]
            bitmap = page.render(scale=2)
            png = bitmap.to_pil().convert("RGB")
            image_path = rendered / f"{path.stem}-page-{index + 1}.png"
            png.save(image_path)
            thumbnail = png.copy()
            thumbnail.thumbnail((480, 680))
            tile = Image.new("RGB", (500, 720), "#dde2e8")
            tile.paste(thumbnail, ((500 - thumbnail.width) // 2, 32))
            ImageDraw.Draw(tile).text((8, 8), f"{path.stem.replace('windows-native-', '')} / {index + 1}", fill="black")
            thumbnails.append(tile)
            bitmap.close()
            page.close()
        pdf.close()
        results.append({"file": path.name, "status": "PASS", "pages": len(pages), "paper": metadata["paper"], "route": metadata["route"], "allPageTextWithin10mmMargins": True, "textBoundsPt": extents, "sha256": hashlib.sha256(path.read_bytes()).hexdigest()})
    for start in range(0, len(thumbnails), 6):
        sheet = Image.new("RGB", (1500, 1440), "white")
        for index, tile in enumerate(thumbnails[start:start + 6]):
            sheet.paste(tile, ((index % 3) * 500, (index // 3) * 720))
        sheet.save(rendered / f"contact-sheet-{start // 6 + 1}.png")
    result = {"status": "PASS", "sourceRevision": native["sourceRevision"], "papers": papers, "reader": "Existing pdfplumber word geometry and bundled PDFium page rasterization", "standard": standard, "results": results, "pdfs": len(paths), "pages": sum(r["pages"] for r in results), "visualInspection": "Requires separate review of every rendered page; automated geometry is not visual acceptance.", "limitations": "No physical printer or system print dialog operation."}
    (directory / "print-final-verification.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"status": "PASS", "pdfs": result["pdfs"], "pages": result["pages"]}))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--a5-only", action="store_true")
    options = parser.parse_args()
    review(options.directory, options.a5_only)
