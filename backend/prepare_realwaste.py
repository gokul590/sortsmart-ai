"""Map the official UCI RealWaste dataset into SortSmart's three classes.

Usage from this folder:
  python prepare_realwaste.py --archive /path/to/realwaste.zip

Source-label mapping:
  recyclable: Cardboard, Glass, Metal, Paper, Plastic
  organic: Food Organics, Vegetation
  general: Miscellaneous Trash, Textile Trash
"""

from __future__ import annotations

import argparse
import json
import random
import shutil
import zipfile
from collections import Counter, defaultdict
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parent
DEFAULT_OUTPUT = ROOT / "data"
IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
MAPPING = {
    "cardboard": "recyclable",
    "glass": "recyclable",
    "metal": "recyclable",
    "paper": "recyclable",
    "plastic": "recyclable",
    "food organics": "organic",
    "vegetation": "organic",
    "miscellaneous trash": "general",
    "textile trash": "general",
}
SPLITS = (("train", 0.70), ("validation", 0.15), ("test", 0.15))


def main() -> None:
    parser = argparse.ArgumentParser(description="Prepare the UCI RealWaste archive for SortSmart.")
    parser.add_argument("--archive", required=True, type=Path, help="Path to UCI's realwaste.zip archive")
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT, help="Destination for train/validation/test folders")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--overwrite", action="store_true", help="Replace previously prepared image files in the destination")
    args = parser.parse_args()

    if not args.archive.is_file():
        raise SystemExit(f"Archive not found: {args.archive}")

    with zipfile.ZipFile(args.archive) as archive:
        by_source: dict[str, list[str]] = defaultdict(list)
        for member in archive.namelist():
            path = PurePosixPath(member)
            if path.suffix.lower() not in IMAGE_EXTENSIONS:
                continue
            source_class = path.parent.name.strip().lower()
            if source_class in MAPPING:
                by_source[source_class].append(member)

        missing = set(MAPPING) - set(by_source)
        if missing:
            raise SystemExit(f"Archive is missing expected RealWaste folders: {sorted(missing)}")

        existing = [p for split, _ in SPLITS for p in (args.output_dir / split).rglob("*") if p.suffix.lower() in IMAGE_EXTENSIONS]
        if existing and not args.overwrite:
            raise SystemExit("Prepared images already exist. Use --overwrite to replace them.")
        if args.overwrite:
            for split, _ in SPLITS:
                base = args.output_dir / split
                if base.exists():
                    for path in base.rglob("*"):
                        if path.is_file() and path.suffix.lower() in IMAGE_EXTENSIONS:
                            path.unlink()

        rng = random.Random(args.seed)
        totals: dict[str, Counter[str]] = {split: Counter() for split, _ in SPLITS}
        copied = 0
        for source_class, members in sorted(by_source.items()):
            rng.shuffle(members)
            count = len(members)
            train_end = int(count * 0.70)
            validation_end = train_end + int(count * 0.15)
            assignments = {
                "train": members[:train_end],
                "validation": members[train_end:validation_end],
                "test": members[validation_end:],
            }
            target_class = MAPPING[source_class]
            for split, _ in SPLITS:
                target_dir = args.output_dir / split / target_class
                target_dir.mkdir(parents=True, exist_ok=True)
                for member in assignments[split]:
                    original = PurePosixPath(member)
                    destination = target_dir / f"{source_class.replace(' ', '_')}__{original.name}"
                    with archive.open(member) as src, destination.open("wb") as dst:
                        shutil.copyfileobj(src, dst)
                    totals[split][target_class] += 1
                    copied += 1

    metadata = {
        "source": "RealWaste — UCI Machine Learning Repository, dataset 908",
        "source_url": "https://archive.ics.uci.edu/dataset/908/realwaste",
        "license": "CC BY 4.0",
        "citation": "Single, S., Iranmanesh, S., & Raad, R. (2023). RealWaste: A Novel Real-Life Data Set for Landfill Waste Classification Using Deep Learning. Information, 14(12), 633. https://doi.org/10.3390/info14120633",
        "split_seed": args.seed,
        "split_ratios": {name: ratio for name, ratio in SPLITS},
        "mapping": MAPPING,
        "counts": {split: dict(counts) for split, counts in totals.items()},
        "total_images": copied,
    }
    args.output_dir.mkdir(parents=True, exist_ok=True)
    (args.output_dir / "dataset_source.json").write_text(json.dumps(metadata, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(metadata["counts"], indent=2))
    print(f"Prepared {copied} images in {args.output_dir}")
    print("The source dataset is CC BY 4.0; keep attribution with project reports and presentations.")


if __name__ == "__main__":
    main()
