import tempfile
import csv
import json
import unittest
from pathlib import Path

from scripts.prepare_shoe_catalog_inventory import build_inventory, write_outputs


class ShoeCatalogInventoryTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.images = self.root / "images"
        self.images.mkdir()
        (self.images / "index.txt").write_text(
            "Catalog A: 3 pages\n"
            "a_page_1.jpg (from Catalog A, page 1)\n"
            "a_page_2.jpg (from Catalog A, page 2)\n"
            "a_page_3.jpg (from Catalog A, page 3)\n",
            encoding="utf-8",
        )
        (self.images / "a_page_1.jpg").write_bytes(b"same-image")
        (self.images / "a_page_2.jpg").write_bytes(b"same-image")

    def tearDown(self):
        self.temp.cleanup()

    def test_inventory_keeps_missing_files_pending_and_detects_exact_duplicate(self):
        rows, duplicates = build_inventory(self.images)
        self.assertEqual(len(rows), 3)
        self.assertTrue(rows[0]["exists"])
        self.assertFalse(rows[2]["exists"])
        self.assertTrue(all(row["automated_analysis_status"] == "en_attente" for row in rows))
        self.assertEqual(rows[1]["exact_duplicate_of"], "a_page_1.jpg")
        self.assertEqual(duplicates, [["a_page_1.jpg", "a_page_2.jpg"]])

    def test_outputs_are_structured_and_explicitly_non_analytical(self):
        paths = write_outputs(
            self.images, self.root / "out", {"a_page_1.jpg"}
        )
        self.assertEqual(set(paths), {"csv", "json", "report"})
        payload = paths["json"].read_text(encoding="utf-8")
        self.assertIn('"analysis_performed": false', payload)
        self.assertIn('"images_automatically_analysed": 0', payload)
        self.assertIn('"images_partially_reviewed_manually": 1', payload)
        self.assertIn("aucune identification visuelle", payload)

    def test_duplicate_index_entry_is_rejected(self):
        with (self.images / "index.txt").open("a", encoding="utf-8") as stream:
            stream.write("a_page_1.jpg (from Catalog A, page 1)\n")
        with self.assertRaisesRegex(ValueError, "Image répétée"):
            build_inventory(self.images)

    def test_csv_and_json_outputs_have_matching_rows_and_pending_status(self):
        paths = write_outputs(self.images, self.root / "out")
        with paths["csv"].open(encoding="utf-8-sig", newline="") as stream:
            rows = list(csv.DictReader(stream))
        payload = json.loads(paths["json"].read_text(encoding="utf-8"))
        self.assertEqual(len(rows), len(payload["images"]))
        self.assertEqual(len(rows), payload["images_indexed"])
        self.assertTrue(all(row["automated_analysis_status"] == "en_attente" for row in rows))


if __name__ == "__main__":
    unittest.main()
