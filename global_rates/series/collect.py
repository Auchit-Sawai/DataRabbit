"""Refresh the published series. One source failing never blocks the others.

    python -m global_rates.series.collect
    python -m global_rates.series.collect --source bis --dry-run
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

from global_rates.series.fetch import FETCHERS
from global_rates.series.store import load_index, save, validate

SERIES_ROOT = Path(__file__).resolve().parents[1] / "data" / "series"


def main(argv: list[str] | None = None) -> int:
    cli = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    cli.add_argument("--source", choices=("all", *FETCHERS), default="all")
    cli.add_argument("--dry-run", action="store_true", help="fetch and validate without writing")
    args = cli.parse_args(argv)
    names = list(FETCHERS) if args.source == "all" else [args.source]
    now = datetime.now(timezone.utc).replace(microsecond=0).isoformat()

    index = load_index(SERIES_ROOT)
    known = {item["id"]: item for item in index["series"]}
    checked = dict(index.get("checked", {}))
    revisions, failures = [], []

    def run(name: str):
        try:
            return FETCHERS[name]()
        except Exception as error:  # isolate one publisher's outage from the rest
            return error

    with ThreadPoolExecutor(len(names)) as pool:
        results = dict(zip(names, pool.map(run, names)))

    for name, result in results.items():
        if isinstance(result, Exception):
            failures.append(f"{name}: {result}")
            continue
        for series in result:
            errors = validate(series)
            if errors:
                failures.extend(errors)
                continue
            if not args.dry_run:
                try:
                    changed = save(series, SERIES_ROOT)
                except ValueError as error:
                    failures.append(str(error))
                    continue
                revisions.extend((now, series.id, *item) for item in changed)
            known[series.id] = series.meta()
        checked[name] = now
        print(f"{name}: {len(result)} series, {sum(s.meta()['observations'] for s in result):,} observations, "
              f"latest {max(s.rows[-1][0] for s in result if s.frequency == 'daily')}")

    if not args.dry_run:
        SERIES_ROOT.mkdir(parents=True, exist_ok=True)
        payload = {"schema_version": 1, "checked": checked, "series": [known[key] for key in sorted(known)]}
        (SERIES_ROOT / "index.json").write_text(json.dumps(payload, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        if revisions:
            log = SERIES_ROOT / "revisions.csv"
            fresh = not log.exists()
            with log.open("a", encoding="utf-8", newline="") as handle:
                writer = csv.writer(handle, lineterminator="\n")
                if fresh:
                    writer.writerow(("detected", "series", "date", "before", "after"))
                writer.writerows(revisions)
        print(f"revisions recorded: {len(revisions)}")
    for failure in failures:
        print(f"FAILED {failure}", file=sys.stderr)
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
