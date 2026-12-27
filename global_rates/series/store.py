"""Read and write series CSV files, and record revisions to published history."""

from __future__ import annotations

import csv
import json
from dataclasses import dataclass, field
from pathlib import Path

Row = tuple[str, ...]


@dataclass
class Series:
    """One publishable file. Values stay as the text the source published."""

    id: str                     # e.g. "policy/US"; also the file path without .csv
    name: str
    category: str               # policy | inflation | curve | overnight | mortgage | ...
    area: str                   # ISO 3166-1 alpha-2, or XM for the euro area
    source: str                 # key in sources.SOURCES
    source_series: str
    frequency: str              # daily | monthly
    rows: list[Row]
    columns: tuple[str, ...] = ("date", "value")
    storage: str = "observations"   # or "changes": only rows where the value moved, plus the latest
    observations: int = 0       # how many observations the source published
    note: str = ""
    unit: str = "percent"
    extra: dict = field(default_factory=dict)

    def meta(self) -> dict:
        return {
            "id": self.id, "name": self.name, "category": self.category, "area": self.area,
            "source": self.source, "source_series": self.source_series, "frequency": self.frequency,
            "unit": self.unit, "storage": self.storage, "columns": list(self.columns),
            "observations": self.observations or len(self.rows), "rows": len(self.rows),
            "first": self.rows[0][0], "last": self.rows[-1][0], "note": self.note, **self.extra,
        }


def to_changes(rows: list[tuple[str, str]]) -> list[Row]:
    """Keep the first row, each row where the value moved, and the latest row.

    A policy rate holds between decisions, so this reproduces the daily series exactly.
    """
    kept: list[Row] = []
    previous = None
    for row in rows:
        if previous is None or float(row[1]) != float(previous):
            kept.append(row)
            previous = row[1]
    if rows and kept[-1][0] != rows[-1][0]:
        kept.append(rows[-1])
    return kept


def read_csv(path: Path) -> tuple[tuple[str, ...], list[Row]]:
    with path.open(encoding="utf-8", newline="") as handle:
        reader = csv.reader(handle)
        header = tuple(next(reader))
        return header, [tuple(row) for row in reader]


def validate(series: Series) -> list[str]:
    errors = []
    dates = [row[0] for row in series.rows]
    if not dates:
        return [f"{series.id}: no rows"]
    if dates != sorted(set(dates)):
        errors.append(f"{series.id}: dates are not unique and ascending")
    for row in series.rows:
        if len(row) != len(series.columns):
            errors.append(f"{series.id}: wrong column count on {row[0]}")
            break
        try:
            [float(value) for value in row[1:] if value != ""]
        except ValueError:
            errors.append(f"{series.id}: non-numeric value on {row[0]}")
            break
    return errors


def find_revisions(old: list[Row], new: list[Row]) -> list[tuple[str, str, str]]:
    """Dates whose published value changed. The last old row is provisional and is ignored."""
    current = {row[0]: "|".join(row[1:]) for row in new}
    found = []
    for row in old[:-1]:
        before = "|".join(row[1:])
        after = current.get(row[0], "")
        if before != after:
            found.append((row[0], before, after))
    return found


def save(series: Series, root: Path) -> list[tuple[str, str, str]]:
    """Write one series and return its revisions. A sharply shorter file is refused."""
    errors = validate(series)
    if errors:
        raise ValueError("; ".join(errors))
    path = root / f"{series.id}.csv"
    revisions: list[tuple[str, str, str]] = []
    if path.exists():
        header, old = read_csv(path)
        if len(series.rows) < 0.9 * len(old):
            raise ValueError(f"{series.id}: {len(series.rows)} rows replaces {len(old)}; refusing a truncated file")
        if header == series.columns:
            if old == series.rows:
                return []
            revisions = find_revisions(old, series.rows)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle, lineterminator="\n")
        writer.writerow(series.columns)
        writer.writerows(series.rows)
    return revisions


def load_index(root: Path) -> dict:
    path = root / "index.json"
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {"series": []}
