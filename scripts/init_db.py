"""Standalone Database Initialization & CSV Import CLI."""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.csv_importer import import_all_csvs  # noqa: E402
from backend.database import SessionLocal, init_schema  # noqa: E402


def main():
    print("Initializing EcoQuest SQLite schema...")
    init_schema()
    print("Importing EGAT CSV datasets (idempotent)...")
    with SessionLocal() as db:
        summary = import_all_csvs(db)
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    print("Done! Database ready.")


if __name__ == "__main__":
    main()
