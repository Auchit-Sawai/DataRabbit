"""Canonical observation model and validation helpers."""

from __future__ import annotations

from dataclasses import asdict, dataclass
from datetime import date, datetime, timezone
from math import isfinite
from typing import Any


@dataclass(frozen=True, slots=True)
class Observation:
    country_name: str | None
    country_code: str | None
    currency: str | None
    institution_name: str | None
    institution_type: str
    rate_category: str
    rate_identifier: str
    rate_name: str
    rate_value: float | None
    unit: str
    observation_date: str
    effective_date: str | None
    publication_date: str | None
    collection_timestamp: str
    source_name: str
    source_id: str
    source_url: str
    source_series_id: str
    frequency: str | None
    licence: str
    original_value: str | None = None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def valid_iso_date(value: str | None) -> bool:
    if value is None:
        return True
    try:
        date.fromisoformat(value)
        return True
    except (TypeError, ValueError):
        return False


def validate_observation(item: Observation | dict[str, Any]) -> list[str]:
    """Return validation errors; empty strings are not accepted for required text."""
    row = item.to_dict() if isinstance(item, Observation) else item
    errors: list[str] = []
    required = (
        "institution_type", "rate_category", "rate_identifier", "rate_name",
        "unit", "observation_date", "collection_timestamp", "source_name",
        "source_id", "source_url", "source_series_id", "licence",
    )
    for field in required:
        if not isinstance(row.get(field), str) or not row[field].strip():
            errors.append(f"{field} must be a non-empty string")
    for field in ("observation_date", "effective_date", "publication_date"):
        if not valid_iso_date(row.get(field)):
            errors.append(f"{field} must be an ISO date or null")
    value = row.get("rate_value")
    if value is not None and (not isinstance(value, (int, float)) or not isfinite(value)):
        errors.append("rate_value must be a finite number or null")
    if row.get("country_code") and len(row["country_code"]) != 3:
        errors.append("country_code must be an ISO 3166-1 alpha-3 code")
    return errors


def parse_number(value: Any) -> float | None:
    """Convert a source value without turning missing, suppressed, or invalid values into zero."""
    if value is None:
        return None
    if isinstance(value, str) and value.strip().lower() in {"", "..", "na", "n/a", "null", "-"}:
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if isfinite(number) else None
