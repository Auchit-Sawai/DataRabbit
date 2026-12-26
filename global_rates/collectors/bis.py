"""BIS SDMX collector for central-bank policy-rate series."""

from __future__ import annotations

import csv
import io
import xml.etree.ElementTree as ET
from datetime import date
from typing import Any

from ..http import make_session
from ..schema import Observation, parse_number, utc_now

BASE_URL = "https://stats.bis.org/api/v2/data/dataflow/BIS/WS_CBPOL/1.0"
SOURCE_NAME = "Bank for International Settlements"
LICENSE = "BIS statistics reuse with attribution; see https://data.bis.org/help/legal"


def _local(name: str) -> str:
    return name.rsplit("}", 1)[-1]


def _iso_date(period: str) -> str | None:
    """Map SDMX time periods to an ISO date without changing their value."""
    period = period.strip()
    try:
        if len(period) == 4 and period.isdigit():
            return f"{period}-01-01"
        if len(period) == 7 and period[4] == "-":
            return f"{period}-01"
        if len(period) == 8 and period[:4].isdigit() and "-Q" in period:
            year, quarter = period.split("-Q")
            month = 1 + (int(quarter) - 1) * 3
            return date(int(year), month, 1).isoformat()
        return date.fromisoformat(period).isoformat()
    except (ValueError, TypeError):
        return None


def _from_xml(body: str, *, source_url: str, collection_time: str) -> list[Observation]:
    root = ET.fromstring(body)
    result: list[Observation] = []
    for series in (node for node in root.iter() if _local(node.tag).lower() == "series"):
        dimensions = dict(series.attrib)
        for key in series:
            if _local(key.tag).lower() in {"serieskey", "key"}:
                for value in key.iter():
                    if _local(value.tag).lower() == "value":
                        code = value.attrib.get("id") or value.attrib.get("concept")
                        if code:
                            dimensions[code] = value.attrib.get("value", "")
        country = dimensions.get("REF_AREA") or dimensions.get("REFAREA") or dimensions.get("COUNTRY")
        frequency = dimensions.get("FREQ") or dimensions.get("FREQUENCY")
        series_key = ".".join(v for k, v in dimensions.items() if k in {"FREQ", "REF_AREA", "REFAREA"} and v)
        for node in series.iter():
            if _local(node.tag).lower() != "obs":
                continue
            attrs = dict(node.attrib)
            period = attrs.get("TIME_PERIOD") or attrs.get("TIME") or attrs.get("OBS_DIMENSION")
            value = attrs.get("OBS_VALUE") or attrs.get("OBSERVATION_VALUE")
            if period is None or value is None:
                for child in node.iter():
                    local = _local(child.tag).lower()
                    if local in {"obsdimension", "time", "time_period"}:
                        period = child.attrib.get("value", period)
                    elif local in {"obsvalue", "observationvalue"}:
                        value = child.attrib.get("value", value)
            observed = _iso_date(period or "")
            if not observed:
                continue
            result.append(_make_observation(country, frequency, series_key, period, value, source_url, collection_time))
    return result


def _from_csv(body: str, *, source_url: str, collection_time: str) -> list[Observation]:
    result: list[Observation] = []
    reader = csv.DictReader(io.StringIO(body))
    for row in reader:
        upper = {str(k).upper(): v for k, v in row.items() if k}
        period = upper.get("TIME_PERIOD") or upper.get("TIME") or upper.get("PERIOD")
        value = upper.get("OBS_VALUE") or upper.get("OBSERVATION_VALUE") or upper.get("VALUE")
        country = upper.get("REF_AREA") or upper.get("REFAREA") or upper.get("COUNTRY")
        frequency = upper.get("FREQ") or upper.get("FREQUENCY")
        observed = _iso_date(period or "")
        if observed:
            key = ".".join(v for v in (frequency, country) if v)
            result.append(_make_observation(country, frequency, key, period, value, source_url, collection_time))
    return result


def _make_observation(country: str | None, frequency: str | None, series_key: str | None,
                      period: str | None, value: Any, source_url: str, collection_time: str) -> Observation:
    country_map = {"US": ("United States", "USA", "USD"), "GB": ("United Kingdom", "GBR", "GBP"),
                   "JP": ("Japan", "JPN", "JPY"), "CA": ("Canada", "CAN", "CAD"),
                   "AU": ("Australia", "AUS", "AUD"), "CH": ("Switzerland", "CHE", "CHF"),
                   "IN": ("India", "IND", "INR"), "SG": ("Singapore", "SGP", "SGD"),
                   "XM": ("Euro area", None, "EUR")}
    name, code, currency = country_map.get(country or "", (None, None, None))
    return Observation(
        country_name=name, country_code=code, currency=currency,
        institution_name=None, institution_type="central_bank",
        rate_category="central_bank_policy", rate_identifier="WS_CBPOL",
        rate_name="Central bank policy rate", rate_value=parse_number(value), unit="percent",
        observation_date=_iso_date(period or "") or "", effective_date=None, publication_date=None,
        collection_timestamp=collection_time, source_name=SOURCE_NAME, source_id="bis",
        source_url=source_url, source_series_id=series_key or "WS_CBPOL", frequency=frequency,
        licence=LICENSE, original_value=None if value is None else str(value),
    )


def parse_bis_response(body: str, *, source_url: str, collection_time: str | None = None) -> list[Observation]:
    """Parse BIS SDMX-ML or CSV responses; missing values stay null."""
    timestamp = collection_time or utc_now()
    stripped = body.lstrip("\ufeff \t\r\n")
    if stripped.startswith("<"):
        return _from_xml(body, source_url=source_url, collection_time=timestamp)
    return _from_csv(body, source_url=source_url, collection_time=timestamp)


def collect_bis(series_keys: list[str] | None = None, *, start_date: str | None = None,
                end_date: str | None = None, timeout: int = 45) -> list[Observation]:
    """Fetch explicitly configured series; no country coverage is assumed."""
    keys = series_keys or ["M.US", "M.GB", "M.JP", "M.CA", "M.AU", "M.CH", "M.IN", "M.SG", "M.XM"]
    session = make_session()
    session.headers.update({"Accept": "text/csv, application/vnd.sdmx.data+csv;version=2.0.0, application/vnd.sdmx.data+json;version=2.0.0, application/vnd.sdmx.data+xml;version=2.1"})
    collected: list[Observation] = []
    for key in keys:
        url = f"{BASE_URL}/{key}"
        period_start = start_date
        period_end = end_date
        if key.startswith("M."):
            period_start = period_start[:7] if period_start and len(period_start) >= 7 else period_start
            period_end = period_end[:7] if period_end and len(period_end) >= 7 else period_end
        params = {k: v for k, v in {"startPeriod": period_start, "endPeriod": period_end}.items() if v}
        response = session.get(url, params=params, timeout=(10, timeout))
        response.raise_for_status()
        source_url = response.url
        collected.extend(parse_bis_response(response.text, source_url=source_url))
    return collected
