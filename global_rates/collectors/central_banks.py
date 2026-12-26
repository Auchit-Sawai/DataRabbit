"""Direct adapters for official central-bank APIs and documented exports.

Series identifiers and their rights must be configured from each institution's own
catalogue. This module deliberately does not guess identifiers or crawl websites.
"""

from __future__ import annotations

import csv
import io
from datetime import date, datetime
from typing import Any
from urllib.parse import urlencode

from ..http import make_session
from ..schema import Observation, parse_number, utc_now


def collect_boc(series: list[dict[str, Any]], *, start_date: str | None = None,
                end_date: str | None = None, timeout: int = 45) -> list[Observation]:
    """Fetch configured Bank of Canada Valet series as JSON."""
    session = make_session()
    result: list[Observation] = []
    for item in series:
        name = item["series_id"]
        url = f"https://www.bankofcanada.ca/valet/observations/{name}/json"
        params = {k: v for k, v in {"start_date": start_date, "end_date": end_date}.items() if v}
        response = session.get(url, params=params, timeout=(10, timeout))
        response.raise_for_status()
        payload = response.json()
        for observation in payload.get("observations", []):
            original = observation.get(name)
            period = observation.get("d")
            if not period:
                continue
            result.append(Observation(
                country_name=item.get("country_name", "Canada"), country_code=item.get("country_code", "CAN"),
                currency=item.get("currency", "CAD"), institution_name="Bank of Canada",
                institution_type="central_bank", rate_category=item["rate_category"],
                rate_identifier=name, rate_name=item["rate_name"], rate_value=parse_number(original),
                unit=item.get("unit", "percent"), observation_date=period, effective_date=None,
                publication_date=None, collection_timestamp=utc_now(), source_name="Bank of Canada Valet",
                source_id="boc", source_url=response.url, source_series_id=name,
                frequency=item.get("frequency"), licence="Bank of Canada terms; retain source attribution",
                original_value=None if original is None else str(original),
            ))
    return result


def parse_boe_csv(body: str, *, series: dict[str, Any], source_url: str,
                  collection_time: str | None = None) -> list[Observation]:
    """Parse a documented Bank of England IADB CSV export."""
    result: list[Observation] = []
    timestamp = collection_time or utc_now()
    for row in csv.reader(io.StringIO(body.lstrip("\ufeff"))):
        if len(row) < 2 or not row[0].strip():
            continue
        if row[0].strip().lower() == "date":
            continue
        parsed = None
        for date_format in ("%Y-%m-%d", "%d %b %Y", "%d %b %y", "%d/%b/%Y", "%d/%b/%y"):
            try:
                parsed = datetime.strptime(row[0].strip(), date_format).date()
                break
            except ValueError:
                pass
        if parsed is None:
            continue
        original = row[1].strip()
        result.append(Observation(
            country_name=series.get("country_name", "United Kingdom"), country_code="GBR", currency="GBP",
            institution_name="Bank of England", institution_type="central_bank",
            rate_category=series["rate_category"], rate_identifier=series["series_code"],
            rate_name=series["rate_name"], rate_value=parse_number(original), unit=series.get("unit", "percent"),
            observation_date=parsed.isoformat(), effective_date=None, publication_date=None,
            collection_timestamp=timestamp, source_name="Bank of England Database", source_id="boe",
            source_url=source_url, source_series_id=series["series_code"], frequency=series.get("frequency"),
            licence=series.get(
                "licence",
                "UK Open Government Licence v3.0; source: Bank of England; data reproduced unchanged",
            ),
            original_value=original,
        ))
    return result


def collect_boe(series: list[dict[str, Any]], *, start_date: str | None = None,
                end_date: str | None = None, timeout: int = 45) -> list[Observation]:
    """Fetch series selected by official IADB codes, one series per request."""
    session = make_session()
    result: list[Observation] = []
    for item in series:
        url = "https://www.bankofengland.co.uk/boeapps/database/_iadb-fromshowcolumns.asp"
        def boe_date(value: str | None, fallback: str) -> str:
            if not value:
                return fallback
            parsed = date.fromisoformat(value[:10])
            return parsed.strftime("%d/%b/%Y")
        start = boe_date(start_date, "01/Jan/1900")
        end = boe_date(end_date, "now") if end_date else "now"
        params = {"csv.x": "yes", "Datefrom": start, "Dateto": end,
                  "SeriesCodes": item["series_code"], "UsingCodes": "Y", "CSVF": "TN", "VPD": "N"}
        response = session.get(url, params=params, timeout=(10, timeout))
        response.raise_for_status()
        result.extend(parse_boe_csv(response.text, series=item, source_url=response.url))
    return result

