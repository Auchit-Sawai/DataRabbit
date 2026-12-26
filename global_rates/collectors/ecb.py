"""ECB SDMX CSV collector for explicitly configured public series."""

from __future__ import annotations

import csv
import io
from typing import Any
from urllib.parse import quote

from ..http import make_session
from ..schema import Observation, parse_number, utc_now

BASE_URL = "https://data-api.ecb.europa.eu/service/data"


def parse_ecb_csv(body: str, *, series: dict[str, Any], source_url: str,
                  collection_time: str | None = None) -> list[Observation]:
    timestamp = collection_time or utc_now()
    rows: list[Observation] = []
    for item in csv.DictReader(io.StringIO(body.lstrip("\ufeff"))):
        upper = {str(k).upper(): v for k, v in item.items() if k}
        period = upper.get("TIME_PERIOD") or upper.get("TIME")
        if not period:
            continue
        observation_date = period if len(period) == 10 else f"{period}-01" if len(period) == 7 else f"{period}-01-01" if len(period) == 4 else None
        if not observation_date:
            continue
        value = upper.get("OBS_VALUE") or upper.get("VALUE")
        freq = upper.get("FREQ") or series.get("frequency")
        rows.append(Observation(
            country_name=series.get("country_name", "Euro area"),
            country_code=series.get("country_code"), currency=series.get("currency", "EUR"),
            institution_name="European Central Bank", institution_type="central_bank",
            rate_category=series["rate_category"], rate_identifier=series["rate_identifier"],
            rate_name=series["rate_name"], rate_value=parse_number(value), unit=series.get("unit", "percent"),
            observation_date=observation_date, effective_date=None, publication_date=None,
            collection_timestamp=timestamp, source_name="European Central Bank", source_id="ecb",
            source_url=source_url, source_series_id=f"{series['dataset']}/{series['key']}",
            frequency=freq, licence="Public ESCB statistics; source attribution required; preserve published values",
            original_value=None if value is None else str(value),
        ))
    return rows


def collect_ecb(series: list[dict[str, Any]], *, start_date: str | None = None,
                end_date: str | None = None, timeout: int = 45) -> list[Observation]:
    session = make_session()
    session.headers["Accept"] = "text/csv"
    result: list[Observation] = []
    for item in series:
        dataset, key = item["dataset"], item["key"]
        url = f"{BASE_URL}/{quote(dataset, safe='')}/{quote(key, safe='.') }"
        params = {k: v for k, v in {"startPeriod": start_date, "endPeriod": end_date, "format": "csvdata"}.items() if v}
        response = session.get(url, params=params, timeout=(10, timeout))
        response.raise_for_status()
        result.extend(parse_ecb_csv(response.text, series=item, source_url=response.url))
    return result
