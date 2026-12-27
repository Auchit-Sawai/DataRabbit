import csv
import io
import json
import zipfile

import pytest
import yaml

from global_rates.series import site
from global_rates.series.fetch import parse_bis_cpi, parse_bis_policy, parse_boe, parse_ecb_countries, parse_ust
from global_rates.series.store import Series, find_revisions, read_csv, save, to_changes, validate
from global_rates.scripts.collect_all import REGISTRY, SERIES_CONFIG


def zipped(rows):
    text = io.StringIO()
    csv.writer(text).writerows(rows)
    blob = io.BytesIO()
    with zipfile.ZipFile(blob, "w") as archive:
        archive.writestr("data.csv", text.getvalue())
    return blob.getvalue()


def make(rows, series_id="policy/US"):
    return Series(id=series_id, name="n", category="policy", area="US", source="bis", source_series="s",
                  frequency="daily", rows=rows)


def test_config_files_are_valid_yaml():
    for path in (REGISTRY, SERIES_CONFIG):
        assert yaml.safe_load(path.read_text(encoding="utf-8"))["version"] == 1


def test_to_changes_keeps_moves_and_latest():
    rows = [("2024-01-01", "5"), ("2024-01-02", "5.0"), ("2024-01-03", "4.75"), ("2024-01-04", "4.75")]
    assert to_changes(rows) == [rows[0], rows[2], rows[3]]


def test_bis_policy_ignores_monthly_and_missing_values():
    head = ["FREQ", "Frequency", "REF_AREA", "Reference area", "2024-01", "2024-01-01", "2024-01-02", "2024-01-03"]
    series = parse_bis_policy(zipped([head, ["D", "", "US", "", "", "5.5", "NaN", "5.25"],
                                      ["M", "", "US", "", "5.4", "", "", ""]]))
    assert [s.id for s in series] == ["policy/US"]
    assert series[0].rows == [("2024-01-01", "5.5"), ("2024-01-03", "5.25")]
    assert series[0].observations == 2


def test_euro_area_series_explains_its_definition_change():
    head = ["FREQ", "Frequency", "REF_AREA", "Reference area", "2024-09-17"]
    assert "deposit facility" in parse_bis_policy(zipped([head, ["D", "", "XM", "", "4.25"]]))[0].note


def test_bis_cpi_uses_year_on_year_rows_only():
    head = ["FREQ", "Frequency", "REF_AREA", "Reference area", "UNIT_MEASURE", "Unit", "2023", "2024-01"]
    series = parse_bis_cpi(zipped([head, ["M", "", "IN", "", "771", "", "", "5.1"], ["M", "", "IN", "", "628", "", "", "180"]]))
    assert series[0].rows == [("2024-01", "5.1")]


def test_ust_parses_dates_and_blank_tenors():
    blob = b'Date,"3 Mo","10 Yr"\n01/03/2000,5.5,\n01/02/2000,,6.5\n'
    series = parse_ust([blob])
    assert [r[0] for r in series.rows] == ["2000-01-02", "2000-01-03"]
    tenors = series.columns.index("10Y")
    assert series.rows[0][tenors] == "6.5" and series.rows[1][tenors] == ""


def test_boe_skips_blank_cells():
    series = parse_boe(b"DATE,IUDSOIA\n02 Jan 2024,5.19\n03 Jan 2024,\n")
    assert series[0].rows == [("2024-01-02", "5.19")]


def test_ecb_keeps_longest_lived_series_per_country():
    head = "KEY,REF_AREA,TIME_PERIOD,OBS_VALUE\n"
    old = "".join(f"OLD,HR,2020-{m:02d},3\n" for m in range(1, 9))
    new = "".join(f"NEW,HR,2023-{m:02d},4\n" for m in range(1, 8))
    series = parse_ecb_countries((head + old + new).encode(), "gov10y")
    assert [s.source_series for s in series] == ["NEW"]


def test_validate_rejects_duplicates_and_text():
    assert validate(make([("2024-01-01", "1"), ("2024-01-01", "2")]))
    assert validate(make([("2024-01-01", "abc")]))
    assert not validate(make([("2024-01-01", "1"), ("2024-01-02", "")]))


def test_save_records_revisions_and_refuses_truncation(tmp_path):
    rows = [(f"2024-01-{d:02d}", "5") for d in range(1, 21)]
    assert save(make(rows), tmp_path) == []
    revised = [(rows[0][0], "5.5"), *rows[1:]]
    assert save(make(revised), tmp_path) == [("2024-01-01", "5", "5.5")]
    with pytest.raises(ValueError, match="truncated"):
        save(make(rows[:5]), tmp_path)
    assert len(read_csv(tmp_path / "policy/US.csv")[1]) == 20


def test_revision_check_ignores_provisional_last_row():
    assert find_revisions([("a", "1"), ("b", "2")], [("a", "1"), ("c", "2")]) == []


def test_month_arithmetic():
    assert site.month_end("2024-02") == "2024-02-29"
    assert site.month_end("2024-12") == "2024-12-31"
    assert site.add_months("2024-01", -1) == "2023-12"
    assert site.year_before("2024-02-29") == "2023-02-28"


def test_economy_summary():
    steps = site.Steps([("2020-01-01", "1"), ("2024-03-01", "2"), ("2024-06-01", "1.75"), ("2024-07-01", "1.75")])
    row = site.describe_economy("US", steps, [("2024-05", "3")], "2024-07-01")
    assert row["stance"] == "cutting"
    assert row["move"] == {"date": "2024-06-01", "from": 2.0, "to": 1.75}
    assert row["change12m"] == 0.75
    assert row["real"] == -1.25
    stale = site.describe_economy("US", steps, [("2023-05", "3")], "2024-07-01")
    assert stale["real"] is None


def test_breadth_counts_three_month_moves():
    steps = {"US": site.Steps([("1999-01-01", "1"), ("2000-02-10", "1.25"), ("2000-06-30", "1.25")])}
    rows = {r["month"]: r for r in site.breadth(steps, "2000-06-30")}
    assert [rows[m]["up"] for m in ("2000-01", "2000-02", "2000-04", "2000-05")] == [0, 1, 1, 0]


def test_committed_series_match_the_index_and_build():
    index = json.loads((site.SERIES_ROOT / "index.json").read_text(encoding="utf-8"))
    for meta in index["series"]:
        header, rows = read_csv(site.SERIES_ROOT / f"{meta['id']}.csv")
        assert list(header) == meta["columns"]
        assert (len(rows), rows[0][0], rows[-1][0]) == (meta["rows"], meta["first"], meta["last"])
    files = site.build()
    overview = files["app/overview.json"]
    assert sum(overview["summary"].values()) == len(overview["economies"])
    assert all(month["up"] + month["down"] <= month["total"] for month in overview["breadth"])
