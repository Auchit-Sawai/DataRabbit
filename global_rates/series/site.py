"""Build the static data API and dashboard bundles from the committed series files.

    python -m global_rates.series.site --out web/data

Uses only the standard library, so the Pages build needs no installation step.
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import unicodedata
from bisect import bisect_right
from datetime import date, timedelta
from pathlib import Path

from global_rates.series.areas import AREAS, EURO_MEMBERS
from global_rates.series.sources import SOURCES
from global_rates.series.store import load_index, read_csv

SERIES_ROOT = Path(__file__).resolve().parents[1] / "data" / "series"
MIN_MOVE = 0.05         # smaller changes are fixing noise, not decisions
ACTIVE_DAYS = 120       # a policy rate with no newer observation is treated as discontinued
STANCE_DAYS = 183       # a bank with no move for this long is "on hold"
CPI_MAX_AGE_MONTHS = 6  # older inflation is not used for a real rate
BREADTH_START = "2000-01"


def slug(name: str) -> str:
    plain = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", plain.lower()).strip("-")


class Steps:
    """A rate that holds its value between changes."""

    def __init__(self, rows):
        self.dates = [row[0] for row in rows]
        self.values = [float(row[1]) for row in rows]

    def at(self, day: str) -> float | None:
        position = bisect_right(self.dates, day) - 1
        return self.values[position] if position >= 0 else None

    def moves(self) -> list[tuple[str, float, float]]:
        return [(self.dates[i], self.values[i - 1], self.values[i]) for i in range(1, len(self.dates))
                if abs(self.values[i] - self.values[i - 1]) >= MIN_MOVE]


def month_end(month: str) -> str:
    year, number = map(int, month.split("-"))
    first_next = date(year + number // 12, number % 12 + 1, 1)
    return (first_next - timedelta(days=1)).isoformat()


def add_months(month: str, count: int) -> str:
    year, number = map(int, month.split("-"))
    total = year * 12 + number - 1 + count
    return f"{total // 12:04d}-{total % 12 + 1:02d}"


def months_between(start: str, end: str) -> list[str]:
    out = [start]
    while out[-1] < end:
        out.append(add_months(out[-1], 1))
    return out


def shift_days(day: str, days: int) -> str:
    return (date.fromisoformat(day) + timedelta(days=days)).isoformat()


def year_before(day: str) -> str:
    return month_shift_day(day, -12)


def month_shift_day(day: str, count: int) -> str:
    month = add_months(day[:7], count)
    return min(f"{month}-{day[8:]}", month_end(month))


def r4(value: float | None) -> float | None:
    return None if value is None else round(value, 4)


def describe_economy(area: str, steps: Steps, cpi: list | None, as_of: str) -> dict:
    last = steps.dates[-1]
    rate = steps.values[-1]
    moves = steps.moves()
    move = moves[-1] if moves else None
    if move and move[0] >= shift_days(as_of, -STANCE_DAYS):
        stance = "hiking" if move[2] > move[1] else "cutting"
    else:
        stance = "hold"
    before = steps.at(year_before(last))
    inflation = inflation_month = real = None
    if cpi:
        inflation_month, inflation = cpi[-1][0], float(cpi[-1][1])
        if inflation_month >= add_months(as_of[:7], -CPI_MAX_AGE_MONTHS):
            real = rate - inflation
    months = months_between(add_months(last[:7], -60), last[:7])
    history = [steps.at(month_end(m)) for m in months_between(add_months(last[:7], -240), last[:7])]
    history = [v for v in history if v is not None]
    iso3, _, name, currency, bank = AREAS[area]
    return {
        "id": area, "iso3": iso3, "name": name, "currency": currency, "bank": bank,
        "rate": r4(rate), "date": last, "stance": stance,
        "move": {"date": move[0], "from": r4(move[1]), "to": r4(move[2])} if move else None,
        "change12m": r4(rate - before) if before is not None else None,
        "inflation": r4(inflation), "inflation_month": inflation_month, "real": r4(real),
        "rank20y": round(100 * sum(v <= rate for v in history) / len(history)),
        "first": steps.dates[0], "spark": [r4(steps.at(month_end(m))) for m in months],
    }


def breadth(active: dict[str, Steps], as_of: str) -> list[dict]:
    """For each month, how many policy rates sit above or below their level three months earlier."""
    out = []
    for month in months_between(BREADTH_START, as_of[:7]):
        up = down = total = 0
        for steps in active.values():
            if steps.dates[-1][:7] < month:
                continue
            now, then = steps.at(month_end(month)), steps.at(month_end(add_months(month, -3)))
            if now is None or then is None:
                continue
            total += 1
            up += now - then >= MIN_MOVE
            down += then - now >= MIN_MOVE
        out.append({"month": month, "up": up, "down": down, "total": total})
    return out


def add_states(series: list[dict]) -> list[dict]:
    """Label each series current, late or ended against the newest one from the same source and frequency."""
    newest: dict[tuple, str] = {}
    for meta in series:
        key = (meta["source"], meta["category"], meta["frequency"])
        newest[key] = max(newest.get(key, ""), meta["last"])
    out = []
    for meta in series:
        latest, last = newest[meta["source"], meta["category"], meta["frequency"]], meta["last"]
        if meta["frequency"] == "daily":
            state = "current" if last >= shift_days(latest, -45) else "ended" if last < year_before(latest) else "late"
        else:
            state = "current" if last >= add_months(latest, -2) else "ended" if last < add_months(latest, -12) else "late"
        out.append({**meta, "state": state})
    return out


def build(root: Path = SERIES_ROOT) -> dict[str, object]:
    """Return every generated file as {relative path: JSON-ready object}."""
    index = load_index(root)
    metas = {item["id"]: item for item in index["series"]}
    data = {key: read_csv(root / f"{key}.csv")[1] for key in metas}

    policy = {key.split("/")[1]: Steps(rows) for key, rows in data.items() if key.startswith("policy/")}
    as_of = max(steps.dates[-1] for steps in policy.values())
    cutoff = shift_days(as_of, -ACTIVE_DAYS)
    active = {area: steps for area, steps in policy.items() if steps.dates[-1] >= cutoff}
    economies = sorted((describe_economy(area, steps, data.get(f"inflation/{area}"), as_of)
                        for area, steps in active.items()), key=lambda e: e["name"])
    feed = sorted(({"id": area, "date": day, "from": r4(a), "to": r4(b)}
                   for area, steps in active.items() for day, a, b in steps.moves()
                   if day >= shift_days(as_of, -365)), key=lambda m: (m["date"], m["id"]), reverse=True)
    stances = [e["stance"] for e in economies]
    totals = {"series": len(metas), "observations": sum(m["observations"] for m in metas.values()),
              "economies": len({m["area"] for m in metas.values()}), "central_banks": len(economies),
              "sources": len({m["source"] for m in metas.values()}),
              "first": min(m["first"] for m in metas.values())}
    summary = {name: stances.count(name) for name in ("hiking", "cutting", "hold")}

    curves = {}
    for area in ("US", "XM"):
        if f"curve/{area}" in metas:
            meta = metas[f"curve/{area}"]
            rows = data[meta["id"]]
            curves[area] = {"tenors": meta["columns"][1:], "dates": [r[0] for r in rows],
                            "rows": [[round(float(x), 3) if x else None for x in r[1:]] for r in rows]}
    inflation = {}
    for key, rows in data.items():
        if key.startswith("inflation/"):
            rows = [r for r in rows if r[0] >= "1950-01"]
            values = {r[0]: round(float(r[1]), 2) for r in rows}
            inflation[key.split("/")[1]] = {"start": rows[0][0],
                                            "values": [values.get(m) for m in months_between(rows[0][0], rows[-1][0])]}
    lines = {key: [[r[0] for r in rows], [round(float(r[1]), 4) for r in rows]] for key, rows in data.items()
             if metas[key]["category"] in {"mortgage", "deposit", "business", "gov10y", "overnight", "gilt"}}
    names = {area: AREAS[area][2] for area in AREAS}
    numeric = {AREAS[a][1]: a for a in AREAS if AREAS[a][1]}
    return {
        "v1/latest.json": {"as_of": as_of, "attribution": "Source: BIS. Compiled by DataRabbit.", "economies": economies},
        "v1/index.json": {"checked": index["checked"], "sources": SOURCES, "totals": totals, "series": add_states(index["series"])},
        "app/overview.json": {"as_of": as_of, "checked": index["checked"], "totals": totals, "summary": summary,
                              "economies": economies, "feed": feed, "breadth": breadth(active, as_of),
                              "names": names, "slugs": {a: slug(n) for a, n in names.items()}, "numeric": numeric, "euro": EURO_MEMBERS},
        "app/policy.json": {area: [s.dates, s.values] for area, s in policy.items()},
        "app/inflation.json": inflation,
        "app/curves.json": curves,
        "app/lines.json": lines,
    }


def write(out: Path, root: Path = SERIES_ROOT) -> dict[str, object]:
    files = build(root)
    for name, payload in files.items():
        path = out / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    for source in root.rglob("*.csv"):
        target = out / "v1" / "series" / source.relative_to(root)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, target)
    return files


def main() -> int:
    cli = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    cli.add_argument("--out", type=Path, default=Path("web/data"))
    files = write(cli.parse_args().out)
    overview = files["app/overview.json"]
    print(f"as of {overview['as_of']}: {overview['totals']} {overview['summary']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
