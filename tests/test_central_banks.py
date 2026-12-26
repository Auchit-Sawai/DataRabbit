import responses

from global_rates.collectors.central_banks import collect_boc, parse_boe_csv


@responses.activate
def test_boc_valet_series_maps_observations():
    url = "https://www.bankofcanada.ca/valet/observations/V39079/json"
    responses.add(responses.GET, url, json={"observations": [{"d": "2025-01-01", "V39079": "3.25"}]}, status=200)
    rows = collect_boc([{"series_id": "V39079", "rate_category": "central_bank_policy", "rate_name": "Target for overnight rate"}])
    assert rows[0].country_code == "CAN"
    assert rows[0].rate_value == 3.25
    assert rows[0].source_series_id == "V39079"


def test_boe_csv_accepts_documented_month_name_date():
    rows = parse_boe_csv("Date,IUMBEDR\n31 Jan 2026,3.75\n",
                         series={"series_code": "IUMBEDR", "rate_category": "central_bank_policy", "rate_name": "Bank Rate"},
                         source_url="https://www.bankofengland.co.uk/test")
    assert rows[0].observation_date == "2026-01-31"
    assert rows[0].rate_value == 3.75
