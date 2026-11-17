"""Guard independent browser-PDF acceptance against text-reader spacing."""
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import verify_pdf_evidence as verifier

TEXT = """XL Demo Wholesale - Synthetic
SALE INVOICE
Demo Traders - Synthetic
Demo Loose Biscuits
Grand total ₹105.00
"""
INFO = "Pages: 1\nPage size: 419.53 x 595.28 pts (A5)\n"


class PDFEvidenceTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.path = Path(temporary.name) / "invoice-1-lines-classic-A5.pdf"
        # Reader calls are mocked here. Integration checks use real Chromium PDFs.
        self.path.write_bytes(b"synthetic PDF reader fixture")

    def inspect(self, text=TEXT, info=INFO):
        def output(command, *arguments):
            return text if command == "pdftotext" else info

        with patch.object(verifier, "pdf_output", side_effect=output):
            return verifier.inspect(
                self.path, 1, "A5", "₹105.00", ["Demo Loose Biscuits"]
            )

    def test_normal_heading(self):
        self.assertEqual(self.inspect()["paper"], "A5")

    def test_poppler_classic_letter_spacing(self):
        text = TEXT.replace("SALE INVOICE", "S ALE IN V O ICE")
        self.assertTrue(self.inspect(text)["totalFound"])

    def test_heading_split_across_lines(self):
        self.assertTrue(self.inspect(TEXT.replace("SALE INVOICE", "SALE\nINVOICE")))

    def test_unicode_heading_spaces(self):
        self.assertTrue(self.inspect(TEXT.replace("SALE INVOICE", "S\u00a0ALE\u2009IN V O ICE")))

    def test_missing_heading_is_rejected(self):
        with self.assertRaisesRegex(AssertionError, "scope"):
            self.inspect(TEXT.replace("SALE INVOICE", ""))

    def test_cancelled_heading_is_rejected(self):
        with self.assertRaisesRegex(AssertionError, "scope"):
            self.inspect(TEXT.replace("SALE INVOICE", "CANCELLED INVOICE"))

    def test_unrelated_heading_substring_is_rejected(self):
        with self.assertRaisesRegex(AssertionError, "scope"):
            self.inspect(TEXT.replace("SALE INVOICE", "WHOLESALE INVOICES"))

    def test_wrong_customer_is_rejected(self):
        with self.assertRaisesRegex(AssertionError, "customer"):
            self.inspect(TEXT.replace("Demo Traders", "Wrong Party"))

    def test_wrong_total_is_rejected(self):
        with self.assertRaisesRegex(AssertionError, "grand total"):
            self.inspect(TEXT.replace("₹105.00", "₹0.00"))

    def test_wrong_item_is_rejected(self):
        with self.assertRaisesRegex(AssertionError, "item names"):
            self.inspect(TEXT.replace("Demo Loose Biscuits", "Wrong Item"))

    def test_duplicate_item_line_is_rejected(self):
        with self.assertRaisesRegex(AssertionError, "line count"):
            self.inspect(TEXT + "Demo Loose Biscuits\n")

    def test_gst_claim_is_rejected(self):
        with self.assertRaisesRegex(AssertionError, "unexpected GST claim"):
            self.inspect(TEXT + "GST TAX INVOICE\n")

    def test_application_chrome_is_rejected(self):
        with self.assertRaisesRegex(AssertionError, "app chrome"):
            self.inspect(TEXT + "Keyboard help\n")

    def test_wrong_paper_size_is_rejected(self):
        with self.assertRaisesRegex(AssertionError, "paper size"):
            self.inspect(info=INFO.replace("(A5)", "(A4)"))


if __name__ == "__main__":
    unittest.main()
