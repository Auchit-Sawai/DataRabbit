"""FRED API adapter with an explicit per-series redistribution gate."""

from __future__ import annotations

import os
from typing import Any

import requests

from ..schema import Observation, parse_number, utc_now

BASE_URL = "https://api.stlouisfed.org/fred/series/observations"
SERIES_URL = "https://api.stlouisfed.org/fred/series"


def parse_fred_payload(payload: dict[str, Any], *, series: dict[str, Any], source_url: str,
                       collection_time: str | None = None) -> list[Observation]:
    timestamp = collection_time or utc_now()
    result: list[Observation] = []
    for item in payload.get("observations", []):
        period = item.get("date")
        if not period:
            continue
        result.append(Observation(
            country_name=series.get("country_name", "United States"), country_code=series.get("country_code", "USA"),
            currency=series.get("currency", "USD"), institution_name=series.get("institution_name"),
            institution_type=series.get("institution_type", "official_statistical_source"),
            rate_category=series["rate_category"], rate_identifier=series["series_id"],
            rate_name=series["rate_name"], rate_value=parse_number(item.get("value")), unit=series.get("unit", "percent"),
            observation_date=period, effective_date=None, publication_date=None,
            collection_timestamp=timestamp, source_name="Federal Reserve Economic Data (FRED)", source_id="fred",
            source_url=source_url, source_series_id=series["series_id"], frequency=series.get("frequency"),
            licence=series.get("license_note", "Per-series rights review required; see FRED API terms"),
            original_value=None if item.get("value") is None else str(item.get("value")),
        ))
    return result


def collect_fred(series: list[dict[str, Any]], *, api_key: str | None = None,
                 start_date: str | None = None, end_date: str | None = None,
                 timeout: int = 45) -> list[Observation]:
    if not series:
        return []
    key = api_key or os.environ.get("FRED_API_KEY")
    if not key:
        raise RuntimeError("FRED_API_KEY is not set")
    session = requests.Session()
    result: list[Observation] = []
    for item in series:
        if item.get("redistribution_status") != "verified_allowed":
            # Do not download a series before an administrator records a series-level rights decision.
            continue
        params = {"series_id": item["series_id"], "api_key": key, "file_type": "json", "limit": 100000, "offset": 0}
        if start_date:
            params["observation_start"] = start_date
        if end_date:
            params["observation_end"] = end_date
        offset = 0
        while True:
            params["offset"] = offset
            response = session.get(BASE_URL, params=params, timeout=(10, timeout))
            if not response.ok:
                # Never include the request URL: FRED v1 puts its API key in the query string.
                raise RuntimeError(f"FRED request failed with HTTP {response.status_code} for {item['series_id']}")
            payload = response.json()
            observations = payload.get("observations", [])
            result.extend(parse_fred_payload(payload, series=item, source_url=f"{BASE_URL}?series_id={item['series_id']}"))
            offset += len(observations)
            if not observations or offset >= int(payload.get("count", offset)):
                break
    return result
