"""Coverage reports derived only from saved observations and source registry state."""

from __future__ import annotations

import json
from collections import defaultdict
from pathlib import Path
from typing import Any

import yaml


def build_coverage(root: Path, registry_path: Path, failed_collectors: list[str] | None = None) -> dict[str, Any]:
    registry = yaml.safe_load(registry_path.read_text(encoding="utf-8")) or {}
    observations: list[dict] = []
    processed = root / "processed"
    if processed.exists():
        for path in processed.rglob("*.json"):
            try:
                rows = json.loads(path.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                continue
            if isinstance(rows, list):
                observations.extend(row for row in rows if isinstance(row, dict))

    by_country: dict[str, list[dict]] = defaultdict(list)
    by_area: dict[str, list[dict]] = defaultdict(list)
    by_source: dict[str, list[dict]] = defaultdict(list)
    categories: set[str] = set()
    for row in observations:
        if row.get("country_code"):
            by_country[row["country_code"]].append(row)
        area_key = row.get("country_code") or row.get("country_name")
        if area_key:
            by_area[str(area_key)].append(row)
        by_source[row.get("source_id", "unknown")].append(row)
        if row.get("rate_category"):
            categories.add(row["rate_category"])

    source_rows = []
    for source_id, source in (registry.get("sources") or {}).items():
        records = by_source.get(source_id, [])
        dates = [r["observation_date"] for r in records if r.get("observation_date")]
        source_rows.append({
            "source_id": source_id,
            "name": source.get("name"),
            "status": source.get("source_status", "unknown"),
            "institution": source.get("institution"),
            "official_website": source.get("official_website"),
            "api_endpoint": source.get("api_endpoint"),
            "api_docs": source.get("api_docs"),
            "authentication": source.get("authentication"),
            "geographic_coverage": source.get("geographic_coverage"),
            "update_frequency": source.get("update_frequency"),
            "historical_period": source.get("historical_period"),
            "data_license": source.get("data_license"),
            "license_url": source.get("license_url"),
            "collection_method": source.get("collection_method"),
            "observations": len(records),
            "categories": sorted({r.get("rate_category") for r in records if r.get("rate_category")}),
            "historical_start": min(dates) if dates else None,
            "latest_observation": max(dates) if dates else None,
            "last_successful_collection": source.get("last_successful_collection"),
            "redistribution_status": source.get("redistribution_status"),
        })

    countries = []
    for code, rows in sorted(by_area.items()):
        dates = [r["observation_date"] for r in rows if r.get("observation_date")]
        iso3 = next((r.get("country_code") for r in rows if r.get("country_code")), None)
        countries.append({
            "iso3": iso3,
            "name": next((r.get("country_name") for r in rows if r.get("country_name")), None),
            "observation_count": len(rows),
            "sources": sorted({r.get("source_id") for r in rows}),
            "categories": sorted({r.get("rate_category") for r in rows if r.get("rate_category")}),
            "historical_start": min(dates) if dates else None,
            "latest_observation": max(dates) if dates else None,
        })

    return {
        "confirmed_coverage": {
            "countries": countries,
            "country_count": len(by_country),
            "geographic_area_count": len(countries),
            "sources_with_observations": sorted(k for k, v in by_source.items() if v),
            "rate_categories": sorted(categories),
            "observation_count": len(observations),
        },
        "source_registry": source_rows,
        "failed_collectors": sorted(set(failed_collectors or [])),
        "missing_datasets": [s["source_id"] for s in source_rows if not s["observations"]],
        "coverage_limitations": [
            "Only observations present in global_rates/data/processed are counted.",
            "Registered or planned sources are not reported as covered.",
            "Dataset reuse restrictions may prevent observations from being committed.",
        ],
    }


def write_coverage(root: Path, registry_path: Path, *, failed_collectors: list[str] | None = None,
                   dry_run: bool = False) -> dict[str, Any]:
    data = build_coverage(root, registry_path, failed_collectors)
    json_path = root / "coverage" / "coverage.json"
    md_path = root / "coverage" / "coverage.md"
    if not dry_run:
        json_path.parent.mkdir(parents=True, exist_ok=True)
        json_path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        write_catalog(root)
        countries = data["confirmed_coverage"]["countries"]
        lines = [
            "# Global Rates coverage", "", "Generated from committed observation files.", "",
            f"- Confirmed countries: **{data['confirmed_coverage']['country_count']}**",
            f"- Countries and areas: **{data['confirmed_coverage']['geographic_area_count']}**",
            f"- Observations: **{data['confirmed_coverage']['observation_count']}**",
            f"- Categories: {', '.join(data['confirmed_coverage']['rate_categories']) or 'none'}",
            f"- Sources with observations: {', '.join(data['confirmed_coverage']['sources_with_observations']) or 'none'}",
            "", "## Countries and areas", "", "| Country or area | ISO3 | Rows | First date | Latest date | Sources |", "|---|---:|---:|---|---|---|",
        ]
        lines.extend(f"| {r['name'] or 'Unknown'} | {r['iso3'] or '—'} | {r['observation_count']} | {r['historical_start']} | {r['latest_observation']} | {', '.join(r['sources'])} |" for r in countries)
        if not countries:
            lines.append("| No committed observations | — | 0 | — | — | — |")
        lines += ["", "## Source status", "", "| Source | Status | Observations | Reuse review |", "|---|---|---:|---|"]
        lines.extend(f"| {r['name']} | {r['status']} | {r['observations']} | {r['redistribution_status']} |" for r in data["source_registry"])
        lines += ["", "## Limitations", ""] + [f"- {x}" for x in data["coverage_limitations"]]
        if data["failed_collectors"]:
            lines += ["", "## Failed collectors", ""] + [f"- {x}" for x in data["failed_collectors"]]
        md_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return data


def write_catalog(root: Path) -> dict[str, Any]:
    """Write a small, deterministic index for the static dashboard."""
    processed = root / "processed"
    datasets = []
    if processed.exists():
        for path in sorted(processed.rglob("*.json")):
            try:
                rows = json.loads(path.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                continue
            if not isinstance(rows, list) or not rows:
                continue
            dates = [row.get("observation_date") for row in rows if isinstance(row, dict) and row.get("observation_date")]
            first = next((row for row in rows if isinstance(row, dict)), {})
            datasets.append({
                "path": path.relative_to(root).as_posix(),
                "source_id": first.get("source_id"),
                "country_code": first.get("country_code"),
                "country_name": first.get("country_name"),
                "rate_category": first.get("rate_category"),
                "rate_identifier": first.get("rate_identifier"),
                "rate_name": first.get("rate_name"),
                "currency": first.get("currency"),
                "row_count": len(rows),
                "first_date": min(dates) if dates else None,
                "latest_date": max(dates) if dates else None,
            })
    catalog = {"schema_version": 1, "dataset_count": len(datasets),
               "observation_count": sum(item["row_count"] for item in datasets), "datasets": datasets}
    target = root / "coverage" / "catalog.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    content = json.dumps(catalog, indent=2, ensure_ascii=False) + "\n"
    if not target.exists() or target.read_text(encoding="utf-8") != content:
        target.write_text(content, encoding="utf-8")
    return catalog

