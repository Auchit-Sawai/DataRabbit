from global_rates.collectors.ecb import parse_ecb_csv


def test_ecb_csv_normalizes_policy_rate_and_provenance():
    spec = {"dataset": "FM", "key": "D.U2.EUR.4F.KR.DFR.LEV", "rate_category": "central_bank_policy",
            "rate_identifier": "DFR", "rate_name": "Deposit facility", "country_name": "Euro area",
            "country_code": None, "currency": "EUR"}
    body = "KEY,FREQ,TIME_PERIOD,OBS_VALUE\nD.U2.EUR.4F.KR.DFR.LEV,D,2025-01-02,3.25\n"
    rows = parse_ecb_csv(body, series=spec, source_url="https://data-api.ecb.europa.eu/test")
    assert len(rows) == 1
    assert rows[0].rate_value == 3.25
    assert rows[0].source_series_id == "FM/D.U2.EUR.4F.KR.DFR.LEV"
    assert rows[0].country_code is None
