"""World Bank WDI interest-rate series collector."""

from __future__ import annotations

from typing import Any
from urllib.parse import quote

from ..http import get_json
from ..schema import Observation, parse_number, utc_now

BASE_URL = "https://api.worldbank.org/v2"
INDICATORS = {
    "FR.INR.DPST": ("deposit", "Deposit interest rate"),
    "FR.INR.LEND": ("lending", "Lending interest rate"),
    "FR.INR.LNDP": ("interest_spread", "Interest rate spread"),
    "FR.INR.RINR": ("real_interest", "Real interest rate"),
}


def parse_worldbank_payload(payload: list[Any], *, source_url: str, collection_time: str | None = None) -> list[Observation]:
    """Parse a World Bank Indicators API page (metadata header + observation rows)."""
    timestamp = collection_time or utc_now()
    if not isinstance(payload, list) or len(payload) < 2 or not isinstance(payload[1], list):
        return []
    rows: list[Observation] = []
    for item in payload[1]:
        if not isinstance(item, dict):
            continue
        indicator = item.get("indicator") or {}
        indicator_id = indicator.get("id")
        if indicator_id not in INDICATORS:
            continue
        category, default_name = INDICATORS[indicator_id]
        country = item.get("country") or {}
        country_code = item.get("countryiso3code") or item.get("country_code")
        # The all-country endpoint includes region aggregates without ISO3 codes.
        if not isinstance(country_code, str) or len(country_code) != 3:
            continue
        year = str(item.get("date") or "")
        if len(year) != 4 or not year.isdigit():
            continue
        original = item.get("value")
        source_name = "World Bank WDI (indicator source may be IMF IFS)"
        rows.append(Observation(
            country_name=country.get("value"), country_code=country_code or None, currency=None,
            institution_name="Commercial or similar banks", institution_type="banking_system",
            rate_category=category, rate_identifier=indicator_id,
            rate_name=indicator.get("value") or default_name, rate_value=parse_number(original), unit="percent",
            observation_date=f"{year}-01-01", effective_date=None, publication_date=None,
            collection_timestamp=timestamp, source_name=source_name, source_id="worldbank",
            source_url=source_url, source_series_id=indicator_id, frequency="annual",
            licence="World Bank terms; verify indicator-level third-party restrictions before redistribution",
            original_value=None if original is None else str(original),
        ))
    return rows


def collect_worldbank(indicators: list[str] | None = None, *, start_date: str | None = None,
                      end_date: str | None = None, countries: list[str] | None = None,
                      per_page: int = 1000) -> list[Observation]:
    selected = indicators or list(INDICATORS)
    result: list[Observation] = []
    for indicator in selected:
        if indicator not in INDICATORS:
            raise ValueError(f"Unregistered World Bank rate indicator: {indicator}")
        country_path = ";".join(countries) if countries else "all"
        path = f"/country/{quote(country_path, safe=';')}/indicator/{quote(indicator, safe='.') }"
        url = f"{BASE_URL}{path}"
        params: dict[str, str | int] = {"format": "json", "per_page": per_page}
        if start_date or end_date:
            params["date"] = f"{start_date or '1960'}:{end_date or '2100'}"
        first = get_json(url, params={**params, "page": 1})
        if not isinstance(first, list) or not first or not isinstance(first[0], dict):
            raise ValueError(f"Unexpected World Bank response for {indicator}")
        pages = int(first[0].get("pages", 1))
        source_url = f"{url}?format=json&per_page={per_page}" + (f"&date={params['date']}" if "date" in params else "")
        result.extend(parse_worldbank_payload(first, source_url=source_url))
        for page in range(2, pages + 1):
            result.extend(parse_worldbank_payload(get_json(url, params={**params, "page": page}), source_url=source_url))
    return result
