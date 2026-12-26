"""Run selected global-rate source collectors and report isolated outcomes."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import yaml

from global_rates.collectors import collect_bis, collect_boc, collect_boe, collect_ecb, collect_fred, collect_worldbank
from global_rates.coverage import write_coverage
from global_rates.schema import validate_observation
from global_rates.storage import save_observations, write_checksum

ROOT = Path(__file__).resolve().parents[2]
DATA_ROOT = ROOT / "global_rates" / "data"
REGISTRY = ROOT / "global_rates" / "config" / "sources.yaml"
SERIES_CONFIG = ROOT / "global_rates" / "config" / "series.yaml"


def parser() -> argparse.ArgumentParser:
    cli = argparse.ArgumentParser(description="Collect and validate official interest-rate observations.")
    cli.add_argument("--source", choices=("all", "bis", "worldbank", "ecb", "fred", "central_banks"), default="all")
    cli.add_argument("--category", help="Keep only this normalized rate category")
    cli.add_argument("--country", action="append", help="ISO alpha-3 country filter (repeatable for multiple countries)")
    cli.add_argument("--start-date", help="Inclusive source start date/year")
    cli.add_argument("--end-date", help="Inclusive source end date/year")
    cli.add_argument("--backfill", action="store_true", help="Request the full available history")
    cli.add_argument("--incremental", action="store_true", help="Request only data from the latest saved date")
    cli.add_argument("--validate-only", action="store_true", help="Validate already saved JSON datasets")
    cli.add_argument("--dry-run", action="store_true", help="Fetch and validate without writing data")
    return cli


def _saved_rows() -> list[dict]:
    rows = []
    root = DATA_ROOT / "processed"
    if root.exists():
        for path in root.rglob("*.json"):
            try:
                data = json.loads(path.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                continue
            if isinstance(data, list):
                rows.extend(data)
    return rows


def _latest_saved_date(source: str) -> str | None:
    dates = [row.get("observation_date") for row in _saved_rows() if row.get("source_id") == source]
    dates = [value for value in dates if isinstance(value, str)]
    return max(dates) if dates else None


def run(argv: list[str] | None = None) -> int:
    args = parser().parse_args(argv)
    registry = yaml.safe_load(REGISTRY.read_text(encoding="utf-8")) or {}
    series_config = yaml.safe_load(SERIES_CONFIG.read_text(encoding="utf-8")) or {}
    if args.validate_only:
        failures = [(i, message) for i, row in enumerate(_saved_rows(), 1) for message in validate_observation(row)]
        print(f"Validation: {len(_saved_rows())} observations, {len(failures)} errors")
        for index, message in failures:
            print(f"row {index}: {message}")
        return 1 if failures else 0

    sources = [args.source] if args.source != "all" else ["bis", "worldbank", "ecb", "fred", "central_banks"]
    summary: dict[str, dict] = {}
    failures: list[str] = []
    for source in sources:
        try:
            start_date = None if args.backfill else args.start_date
            if args.incremental and not start_date:
                # Re-request the latest saved period so publisher revisions are detectable.
                start_date = _latest_saved_date(source)
                # On a clean checkout, start with a bounded window. Full history is
                # explicit via --backfill, avoiding an accidental all-history run.
                if start_date is None:
                    start_date = "2020-01-01"
            if source == "bis":
                keys = series_config.get("bis", {}).get("series_keys")
                rows = collect_bis(series_keys=keys, start_date=start_date, end_date=args.end_date)
            elif source == "worldbank":
                indicators = series_config.get("worldbank", {}).get("indicators")
                if source == "worldbank" and start_date and len(start_date) > 4:
                    start_date = start_date[:4]
                rows = collect_worldbank(indicators=indicators, start_date=start_date, end_date=args.end_date,
                                         countries=args.country)
            elif source == "ecb":
                rows = collect_ecb(series_config.get("ecb", {}).get("series", []),
                                   start_date=start_date, end_date=args.end_date)
            elif source == "fred":
                rows = collect_fred(series_config.get("fred", {}).get("series", []),
                                    start_date=start_date, end_date=args.end_date)
            elif source == "central_banks":
                rows = []
                rows.extend(collect_boc(series_config.get("central_banks", {}).get("boc", []),
                                        start_date=start_date, end_date=args.end_date))
                rows.extend(collect_boe(series_config.get("central_banks", {}).get("boe", []),
                                        start_date=start_date, end_date=args.end_date))
            else:
                raise ValueError("Collector is not implemented")
            if args.category:
                rows = [row for row in rows if row.rate_category == args.category]
            errors = [(idx, error) for idx, row in enumerate(rows, 1) for error in validate_observation(row)]
            if errors:
                raise ValueError(f"{len(errors)} observation validation errors; first: {errors[0]}")

            if source == "central_banks":
                source_groups = {key: [row for row in rows if row.source_id == key] for key in {r.source_id for r in rows}}
            else:
                source_groups = {source: rows}
            grouped_summary = {}
            for source_id, group in source_groups.items():
                rights = registry.get("sources", {}).get(source_id, {}).get("redistribution_status") or "unknown"
                allowed = rights in {"allowed_with_attribution", "allowed_with_attribution_unmodified"}
                if source_id in {"worldbank", "fred"}:
                    # World Bank rate indicators cite IMF IFS; FRED rights are series-specific.
                    allowed = source_id == "fred" and all(
                        item.get("redistribution_status") == "verified_allowed"
                        for item in series_config.get("fred", {}).get("series", [])
                        if any(row.source_series_id == item.get("series_id") for row in group)
                    )
                if source_id == "boc":
                    allowed = False  # API access is confirmed; repository redistribution terms need review.
                if source_id == "boe":
                    selected = [item for item in series_config.get("central_banks", {}).get("boe", [])
                                if any(row.source_series_id == item.get("series_code") for row in group)]
                    allowed = bool(selected) and all(item.get("redistribution_status") == "verified_allowed" for item in selected)
                if group and not allowed:
                    grouped_summary[source_id] = {"fetched": len(group), "saved": 0,
                                                  "status": "blocked_by_redistribution_review"}
                    print(f"{source_id}: fetched {len(group)} observations; none saved (redistribution review required).")
                    continue
                stats = save_observations(group, DATA_ROOT, dry_run=args.dry_run, redistribution_allowed=allowed)
                grouped_summary[source_id] = {"fetched": len(group), **stats, "status": "ok"}
                print(f"{source_id}: {len(group)} observations; {stats}; dry_run={args.dry_run}")
            summary[source] = {"status": "ok", "sources": grouped_summary} if source == "central_banks" else grouped_summary[source]
        except Exception as exc:  # one source must not prevent the remaining sources from reporting
            failures.append(source)
            summary[source] = {"status": "failed", "error": f"{type(exc).__name__}: {exc}"}
            print(f"{source}: FAILED: {type(exc).__name__}: {exc}", file=sys.stderr)

    if not args.dry_run:
        write_coverage(DATA_ROOT, REGISTRY, failed_collectors=failures)
        for path in (DATA_ROOT / "processed").rglob("*.json") if (DATA_ROOT / "processed").exists() else []:
            write_checksum(path)
    print(json.dumps({"sources": summary, "failed_collectors": failures}, indent=2))
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(run())
