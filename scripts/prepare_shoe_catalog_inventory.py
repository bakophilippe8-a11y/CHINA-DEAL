"""Build a non-analytical inventory for the shoe catalog source pages.

This utility never calls a model and never claims that a page was visually
analysed. It preserves the source index, verifies file presence, and finds
byte-identical duplicate JPGs by SHA-256.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

INDEX_LINE_RE = re.compile(
    r"^(?P<image>.+?\.jpg)\s*\(from\s+(?P<catalog>.+?),\s*page\s+(?P<page>\d+)\)$",
    re.IGNORECASE,
)
CSV_FIELDS = [
    "image_file", "source_catalog", "page_number", "exists", "size_bytes",
    "sha256", "exact_duplicate_of", "automated_analysis_status",
    "manual_review_status",
]


def read_index(images_dir: Path) -> list[dict[str, Any]]:
    index_path = images_dir / "index.txt"
    if not index_path.is_file():
        raise FileNotFoundError(f"Index absent: {index_path}")
    rows = []
    seen = set()
    for line_number, raw in enumerate(index_path.read_text(encoding="utf-8").splitlines(), 1):
        match = INDEX_LINE_RE.match(raw.strip())
        if not match:
            continue
        image = match.group("image").strip()
        if Path(image).name != image:
            raise ValueError(f"Chemin image invalide à la ligne {line_number}: {image}")
        if image in seen:
            raise ValueError(f"Image répétée dans l’index: {image}")
        seen.add(image)
        rows.append({
            "image_file": image,
            "source_catalog": match.group("catalog").strip(),
            "page_number": int(match.group("page")),
        })
    if not rows:
        raise ValueError(f"Aucune entrée image reconnue dans {index_path}")
    return rows


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def build_inventory(
    images_dir: Path, partially_reviewed: set[str] | None = None
) -> tuple[list[dict[str, Any]], list[list[str]]]:
    partially_reviewed = partially_reviewed or set()
    rows = read_index(images_dir)
    hash_to_names: dict[str, list[str]] = defaultdict(list)
    for row in rows:
        path = images_dir / row["image_file"]
        row["exists"] = path.is_file()
        row["size_bytes"] = path.stat().st_size if path.is_file() else None
        row["sha256"] = sha256_file(path) if path.is_file() else None
        row["automated_analysis_status"] = "en_attente"
        row["manual_review_status"] = (
            "partiellement_examinée" if row["image_file"] in partially_reviewed
            else "non_examinée"
        )
        if row["sha256"]:
            hash_to_names[row["sha256"]].append(row["image_file"])
    duplicate_groups = [sorted(names) for names in hash_to_names.values() if len(names) > 1]
    first_by_hash = {digest: sorted(names)[0] for digest, names in hash_to_names.items()}
    for row in rows:
        if row["sha256"] and len(hash_to_names[row["sha256"]]) > 1:
            first = first_by_hash[row["sha256"]]
            row["exact_duplicate_of"] = first if row["image_file"] != first else ""
        else:
            row["exact_duplicate_of"] = ""
    return rows, sorted(duplicate_groups)


def write_outputs(
    images_dir: Path, output_dir: Path, partially_reviewed: set[str] | None = None
) -> dict[str, Path]:
    rows, duplicate_groups = build_inventory(images_dir, partially_reviewed)
    output_dir.mkdir(parents=True, exist_ok=True)
    csv_path = output_dir / "image_inventory.csv"
    json_path = output_dir / "image_inventory.json"
    report_path = output_dir / "inventory_report.md"
    with csv_path.open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=CSV_FIELDS)
        writer.writeheader()
        writer.writerows(rows)
    found = sum(bool(row["exists"]) for row in rows)
    partial = sum(row["manual_review_status"] == "partiellement_examinée" for row in rows)
    untouched = sum(row["manual_review_status"] == "non_examinée" for row in rows)
    payload = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "result_type": "inventaire des sources — aucune identification visuelle",
        "analysis_performed": False,
        "images_indexed": len(rows),
        "images_found": found,
        "images_missing": len(rows) - found,
        "images_automatically_analysed": 0,
        "images_awaiting_analysis": len(rows),
        "images_partially_reviewed_manually": partial,
        "images_not_reviewed_manually": untouched,
        "exact_duplicate_groups": duplicate_groups,
        "images": rows,
    }
    json_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    duplicate_lines = [
        "- " + ", ".join(f"`{name}`" for name in group)
        for group in duplicate_groups
    ] or ["- Aucun doublon binaire exact détecté."]
    report = [
        "# Inventaire des images du catalogue chaussures — CHINA DEAL", "",
        "Cet inventaire vérifie les fichiers et repère les doublons binaires. "
        "Il n’effectue aucune reconnaissance visuelle et ne constitue pas un résultat d’identification.", "",
        f"- Entrées d’index : {len(rows)}",
        f"- Fichiers présents : {found}",
        f"- Fichiers absents : {len(rows) - found}",
        "- Images analysées automatiquement : 0",
        f"- Images en attente d’analyse : {len(rows)}",
        f"- Pages partiellement examinées manuellement : {partial}",
        f"- Pages non examinées manuellement : {untouched}",
        f"- Groupes de doublons exacts : {len(duplicate_groups)}", "",
        "## Doublons exacts", "", *duplicate_lines, "",
        "Les ressemblances visuelles entre produits ne sont pas évaluées par cet inventaire. "
        "Aucune référence fournisseur ni marque n’est déduite des noms de fichiers.", "",
    ]
    report_path.write_text("\n".join(report), encoding="utf-8")
    return {"csv": csv_path, "json": json_path, "report": report_path}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--images-dir", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument(
        "--partially-reviewed", action="append", default=[], metavar="IMAGE_FILE",
        help="nom exact d’une page examinée manuellement en partie (répétable)",
    )
    args = parser.parse_args()
    paths = write_outputs(args.images_dir, args.output_dir, set(args.partially_reviewed))
    for name, path in paths.items():
        print(f"{name}: {path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
