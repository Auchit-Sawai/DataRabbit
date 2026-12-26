from global_rates.collectors.fred import parse_fred_payload


def test_fred_missing_value_and_series_id_are_preserved():
    spec = {"series_id": "DFF", "rate_category": "overnight", "rate_name": "Effective federal funds rate"}
    payload = {"observations": [{"date": "2025-01-01", "value": "."}]}
    rows = parse_fred_payload(payload, series=spec, source_url="https://api.stlouisfed.org/fred/series/observations?series_id=DFF")
    assert len(rows) == 1
    assert rows[0].rate_value is None
    assert rows[0].source_series_id == "DFF"
