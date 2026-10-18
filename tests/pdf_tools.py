"""Read existing PDF bytes with installed Poppler or the bundled Python reader.

No PDF is created or changed. The fallback supplies the same text/word geometry
to the existing independent assertions and records its actual backend.
"""
from pathlib import Path
import shutil
import subprocess
import xml.etree.ElementTree as ET


def reader_name():
    if shutil.which("pdftotext"):
        return "Poppler pdftotext/pdfinfo"
    import pdfplumber
    return f"pdfplumber {pdfplumber.__version__} text/word geometry; Poppler pdfinfo"


def output(*arguments):
    if arguments[0] != "pdftotext" or shutil.which("pdftotext"):
        return subprocess.check_output(arguments, text=True, encoding="utf-8")
    import pdfplumber
    path = Path(arguments[-2])
    with pdfplumber.open(path) as pdf:
        if "-bbox" not in arguments:
            return "\f".join(page.extract_text() or "" for page in pdf.pages) + "\f"
        root = ET.Element("html")
        document = ET.SubElement(ET.SubElement(root, "body"), "doc")
        for page in pdf.pages:
            node = ET.SubElement(document, "page", width=str(page.width), height=str(page.height))
            for word in page.extract_words():
                child = ET.SubElement(node, "word", xMin=str(word["x0"]), xMax=str(word["x1"]), yMin=str(word["top"]), yMax=str(word["bottom"]))
                child.text = word["text"]
        return ET.tostring(root, encoding="unicode")
