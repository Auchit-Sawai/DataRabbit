"""Fetch and parse each publisher's files into Series objects."""

from __future__ import annotations

import csv
import io
import re
import zipfile
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime

from global_rates.http import make_session
from global_rates.series.areas import AREAS
from global_rates.series.store import Series, to_changes

BIS = "https://data.bis.org/static/bulk/{}_csv_col.zip"
ECB = "https://data-api.ecb.europa.eu/service/data/{}"
BOE = "https://www.bankofengland.co.uk/boeapps/database/_iadb-fromshowcolumns.asp"
UST = ("https://home.treasury.gov/resource-center/data-chart-center/interest-rates/"
       "daily-treasury-rates.csv/{0}/all?type=daily_treasury_yield_curve&field_tdr_date_value={0}&page&_format=csv")

EMPTY = {"", "NaN", "N/A"}


def _get(url: str, params: dict | None = None) -> bytes:
    response = make_session().get(url, params=params, timeout=(10, 90))
    response.raise_for_status()
    return response.content


# ---------------------------------------------------------------- BIS

def _bis_rows(blob: bytes):
    with zipfile.ZipFile(io.BytesIO(blob)) as archive:
        with archive.open(archive.namelist()[0]) as handle:
            reader = csv.reader(io.TextIOWrapper(handle, encoding="utf-8", newline=""))
            header = next(reader)
            for row in reader:
                yield header, row


POLICY_NOTES = {
    "US": "Midpoint of the federal funds target range in recent years; the effective rate in earlier decades.",
    "XM": "Main refinancing rate until 17 September 2024, deposit facility rate after. "
          "That switch accounts for 0.50 points of the fall recorded on 18 September 2024.",
}


def parse_bis_policy(blob: bytes) -> list[Series]:
    out = []
    for header, row in _bis_rows(blob):
        if row[0] != "D" or row[2] not in AREAS:
            continue
        points = [(header[i], row[i]) for i in range(len(header))
                  if re.fullmatch(r"\d{4}-\d\d-\d\d", header[i]) and row[i] not in EMPTY]
        if not points:
            continue
        area = row[2]
        note = POLICY_NOTES.get(area, "")
        out.append(Series(
            id=f"policy/{area}", name=f"{AREAS[area][2]} policy rate", category="policy", area=area,
            source="bis", source_series=f"WS_CBPOL D.{area}", frequency="daily", rows=to_changes(points),
            storage="changes", observations=len(points), note=note))
    return out


def parse_bis_cpi(blob: bytes) -> list[Series]:
    out = []
    for header, row in _bis_rows(blob):
        if row[0] != "M" or row[4] != "771" or row[2] not in AREAS:
            continue
        points = [(header[i], row[i]) for i in range(len(header))
                  if re.fullmatch(r"\d{4}-\d\d", header[i]) and row[i] not in EMPTY]
        if points:
            area = row[2]
            out.append(Series(
                id=f"inflation/{area}", name=f"{AREAS[area][2]} inflation", category="inflation", area=area,
                source="bis", source_series=f"WS_LONG_CPI M.{area}.771", frequency="monthly", rows=points,
                note="Consumer prices, change on a year earlier."))
    return out


def fetch_bis() -> list[Series]:
    return parse_bis_policy(_get(BIS.format("WS_CBPOL"))) + parse_bis_cpi(_get(BIS.format("WS_LONG_CPI")))


# ---------------------------------------------------------------- ECB

EURO_CURVE = {"SR_3M": "3M", "SR_1Y": "1Y", "SR_2Y": "2Y", "SR_3Y": "3Y", "SR_5Y": "5Y", "SR_7Y": "7Y",
              "SR_10Y": "10Y", "SR_20Y": "20Y", "SR_30Y": "30Y"}

ECB_COUNTRY_SETS = {
    # category: (dataset/key, label, note)
    "mortgage": ("MIR/M..B.A2C.AM.R.A.2250.EUR.N", "mortgage rate",
                 "New loans to households for house purchase, all maturities."),
    "deposit": ("MIR/M..B.L22.A.R.A.2250.EUR.N", "savings rate",
                "New household deposits with an agreed maturity."),
    "business": ("MIR/M..B.A2A.A.R.A.2240.EUR.N", "business loan rate",
                 "New loans to non-financial companies, excluding overdrafts."),
    "gov10y": ("IRS/M..L.L40.CI.0000..N.Z", "10-year government yield",
               "Long-term interest rate used for EU convergence, monthly average."),
}


def _ecb_csv(blob: bytes) -> dict[str, list[dict]]:
    grouped: dict[str, list[dict]] = defaultdict(list)
    for row in csv.DictReader(io.StringIO(blob.decode("utf-8-sig"))):
        if row["OBS_VALUE"] not in EMPTY:
            grouped[row["KEY"]].append(row)
    return grouped


def parse_ecb_countries(blob: bytes, category: str) -> list[Series]:
    _, label, note = ECB_COUNTRY_SETS[category]
    out = []
    for key, rows in _ecb_csv(blob).items():
        area = "XM" if rows[0]["REF_AREA"] == "U2" else rows[0]["REF_AREA"]
        # Countries that joined the euro have an older national-currency series; keep the longest-lived one.
        if area not in AREAS or len(rows) < 6:
            continue
        points = sorted((r["TIME_PERIOD"], r["OBS_VALUE"]) for r in rows)
        out.append(Series(id=f"{category}/{area}", name=f"{AREAS[area][2]} {label}", category=category, area=area,
                          source="ecb", source_series=key, frequency="monthly", rows=points, note=note))
    best: dict[str, Series] = {}
    for item in out:
        held = best.get(item.id)
        if held is None or (item.rows[-1][0], len(item.rows)) > (held.rows[-1][0], len(held.rows)):
            best[item.id] = item
    return list(best.values())


def parse_ecb_curve(blob: bytes) -> Series:
    table: dict[str, dict[str, str]] = defaultdict(dict)
    for rows in _ecb_csv(blob).values():
        for row in rows:
            table[row["TIME_PERIOD"]][EURO_CURVE[row["DATA_TYPE_FM"]]] = row["OBS_VALUE"]
    tenors = tuple(EURO_CURVE.values())
    return Series(id="curve/XM", name="Euro area AAA government curve", category="curve", area="XM", source="ecb",
                  source_series="YC.B.U2.EUR.4F.G_N_A.SV_C_YM", frequency="daily", columns=("date",) + tenors,
                  rows=[(day,) + tuple(table[day].get(t, "") for t in tenors) for day in sorted(table)],
                  observations=sum(len(v) for v in table.values()),
                  note="Spot rates estimated by the ECB from AAA-rated euro area central government bonds.")


def fetch_ecb() -> list[Series]:
    params = {"format": "csvdata", "detail": "dataonly"}
    jobs = {category: spec[0] for category, spec in ECB_COUNTRY_SETS.items()}
    jobs["curve"] = "YC/B.U2.EUR.4F.G_N_A.SV_C_YM." + "+".join(EURO_CURVE)
    jobs["estr"] = "EST/B.EU000A2X2A25.WT"
    with ThreadPoolExecutor(3) as pool:
        blobs = dict(zip(jobs, pool.map(lambda key: _get(ECB.format(key), params), jobs.values())))
    out = [s for category in ECB_COUNTRY_SETS for s in parse_ecb_countries(blobs[category], category)]
    out.append(parse_ecb_curve(blobs["curve"]))
    estr = next(iter(_ecb_csv(blobs["estr"]).values()))
    out.append(Series(id="overnight/ESTR", name="€STR overnight rate", category="overnight", area="XM", source="ecb",
                      source_series="EST.B.EU000A2X2A25.WT", frequency="daily",
                      rows=sorted((r["TIME_PERIOD"], r["OBS_VALUE"]) for r in estr),
                      note="Euro short-term rate, volume-weighted trimmed mean."))
    return out


# ---------------------------------------------------------------- Bank of England

BOE_SERIES = {
    "IUDSOIA": ("overnight/SONIA", "SONIA overnight rate", "overnight", "Sterling overnight index average."),
    "IUDSNPY": ("gilt/5Y", "UK 5-year gilt yield", "gilt", "Nominal par yield."),
    "IUDMNPY": ("gilt/10Y", "UK 10-year gilt yield", "gilt", "Nominal par yield."),
    "IUDLNPY": ("gilt/20Y", "UK 20-year gilt yield", "gilt", "Nominal par yield."),
}


def parse_boe(blob: bytes) -> list[Series]:
    rows = list(csv.DictReader(io.StringIO(blob.decode("utf-8-sig"))))
    out = []
    for code, (series_id, name, category, note) in BOE_SERIES.items():
        points = [(datetime.strptime(r["DATE"], "%d %b %Y").date().isoformat(), r[code].strip())
                  for r in rows if (r.get(code) or "").strip() not in EMPTY]
        if points:
            out.append(Series(id=series_id, name=name, category=category, area="GB", source="boe",
                              source_series=code, frequency="daily", rows=sorted(points), note=note))
    return out


def fetch_boe() -> list[Series]:
    return parse_boe(_get(BOE, {
        "csv.x": "yes", "Datefrom": "01/Jan/1990", "Dateto": "now", "SeriesCodes": ",".join(BOE_SERIES),
        "UsingCodes": "Y", "CSVF": "TN", "VPD": "N"}))


# ---------------------------------------------------------------- US Treasury

UST_TENORS = {"1 Mo": "1M", "2 Mo": "2M", "3 Mo": "3M", "4 Mo": "4M", "6 Mo": "6M", "1 Yr": "1Y", "2 Yr": "2Y",
              "3 Yr": "3Y", "5 Yr": "5Y", "7 Yr": "7Y", "10 Yr": "10Y", "20 Yr": "20Y", "30 Yr": "30Y"}


def parse_ust(blobs: list[bytes]) -> Series:
    table = {}
    for blob in blobs:
        for row in csv.DictReader(io.StringIO(blob.decode("utf-8-sig"))):
            day = datetime.strptime(row["Date"], "%m/%d/%Y").date().isoformat()
            values = tuple("" if (row.get(c) or "").strip() in EMPTY else row[c].strip() for c in UST_TENORS)
            if any(values):
                table[day] = values
    return Series(id="curve/US", name="US Treasury curve", category="curve", area="US", source="ust",
                  source_series="daily_treasury_yield_curve", frequency="daily",
                  columns=("date",) + tuple(UST_TENORS.values()), rows=[(d,) + table[d] for d in sorted(table)],
                  observations=sum(1 for v in table.values() for x in v if x),
                  note="Par yields on the most recently auctioned Treasury securities.")


def fetch_ust() -> list[Series]:
    years = range(1990, date.today().year + 1)
    with ThreadPoolExecutor(4) as pool:
        return [parse_ust(list(pool.map(lambda year: _get(UST.format(year)), years)))]


FETCHERS = {"bis": fetch_bis, "ecb": fetch_ecb, "boe": fetch_boe, "ust": fetch_ust}
