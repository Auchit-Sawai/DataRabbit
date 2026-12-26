"""Deterministic partitioned output, revision retention and checksums."""

from __future__ import annotations

import csv
import hashlib
import json
import os
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterable

from .schema import Observation

FIELDS = list(Observation.__dataclass_fields__)
KEY_FIELDS = ("source_id", "source_series_id", "observation_date")


def _key(row: dict) -> tuple:
    return tuple(row.get(field) for field in KEY_FIELDS)


def _atomic_write(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(path.suffix + ".tmp")
    temp.write_text(content, encoding="utf-8", newline="")
    os.replace(temp, path)


def _read_json_rows(path: Path) -> list[dict]:
    if not path.exists():
        return []
    try:
        parsed = json.loads(path.read_text(encoding="utf-8"))
        return parsed if isinstance(parsed, list) else []
    except (OSError, json.JSONDecodeError):
        return []


def save_observations(
    rows: Iterable[Observation], root: Path, *, dry_run: bool = False,
    redistribution_allowed: bool = True,
) -> dict[str, int]:
    """Upsert rows; keep old values as revisions and avoid touching unchanged files."""
    incoming = list(rows)
    if incoming and not redistribution_allowed:
        raise PermissionError("This source is not cleared for repository redistribution")

    grouped: dict[tuple[str, str, str, str], list[dict]] = defaultdict(list)
    for observation in incoming:
        row = observation.to_dict()
        year = row["observation_date"][:4]
        country = row.get("country_code") or "UNK"
        grouped[(row["source_id"], row["rate_category"], country, year)].append(row)

    stats = {"new": 0, "revised": 0, "unchanged": 0, "files_changed": 0}
    for (source, category, country, year), additions in grouped.items():
        path = root / "processed" / source / category / country / f"{year}.json"
        current = _read_json_rows(path)
        by_key = {_key(row): row for row in current}
        revisions: list[dict] = []
        for row in additions:
            key = _key(row)
            old = by_key.get(key)
            if old is None:
                by_key[key] = row
                stats["new"] += 1
            elif old.get("rate_value") != row.get("rate_value") or old.get("original_value") != row.get("original_value"):
                revisions.append({"superseded_at": row["collection_timestamp"], "superseded_observation": old})
                by_key[key] = row
                stats["revised"] += 1
            else:
                # A no-op run must not churn timestamps or rewrite old rows.
                stats["unchanged"] += 1
        merged = sorted(by_key.values(), key=lambda x: (x["observation_date"], x["source_series_id"]))
        text = json.dumps(merged, ensure_ascii=False, indent=2) + "\n"
        if not dry_run and (not path.exists() or path.read_text(encoding="utf-8") != text):
            _atomic_write(path, text)
            stats["files_changed"] += 1
        if revisions and not dry_run:
            revision_path = root / "metadata" / "revisions" / f"{source}.jsonl"
            existing = revision_path.read_text(encoding="utf-8") if revision_path.exists() else ""
            appended = "".join(json.dumps(r, ensure_ascii=False, sort_keys=True) + "\n" for r in revisions)
            _atomic_write(revision_path, existing + appended)

        # CSV mirrors JSON for spreadsheet users; it is only rewritten when data changes.
        csv_path = path.with_suffix(".csv")
        from io import StringIO
        buffer = StringIO(newline="")
        writer = csv.DictWriter(buffer, fieldnames=FIELDS, extrasaction="ignore", lineterminator="\n")
        writer.writeheader()
        writer.writerows(merged)
        csv_text = buffer.getvalue()
        if not dry_run and (not csv_path.exists() or csv_path.read_text(encoding="utf-8") != csv_text):
            _atomic_write(csv_path, csv_text)
            stats["files_changed"] += 1

    return stats


def write_checksum(path: Path, *, dry_run: bool = False) -> str:
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    sidecar = path.with_suffix(path.suffix + ".sha256")
    if not dry_run:
        _atomic_write(sidecar, f"{digest}  {path.name}\n")
    return digest
