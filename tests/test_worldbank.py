from global_rates.collectors.worldbank import parse_worldbank_payload
import responses
from global_rates.collectors.worldbank import collect_worldbank


def test_worldbank_parser_keeps_missing_and_source_metadata():
    payload = [{"page": 1, "pages": 1}, [{
        "country": {"value": "India"}, "countryiso3code": "IND", "date": "2022",
        "value": None, "indicator": {"id": "FR.INR.DPST", "value": "Deposit interest rate (%)"},
    }, {
        "country": {"value": "World"}, "countryiso3code": "", "date": "2022",
        "value": 8.0, "indicator": {"id": "FR.INR.DPST", "value": "Deposit interest rate (%)"},
    }]]
    rows = parse_worldbank_payload(payload, source_url="https://api.worldbank.org/test", collection_time="2026-01-01T00:00:00+00:00")
    assert len(rows) == 1
    assert rows[0].country_code == "IND"
    assert rows[0].rate_value is None
    assert rows[0].rate_category == "deposit"
    assert rows[0].source_series_id == "FR.INR.DPST"


@responses.activate
def test_worldbank_collector_paginates_country_filtered_request():
    url = "https://api.worldbank.org/v2/country/IND/indicator/FR.INR.DPST"
    first = [{"page": 1, "pages": 2}, [{"country": {"value": "India"}, "countryiso3code": "IND", "date": "2021",
                                           "value": 3.0, "indicator": {"id": "FR.INR.DPST", "value": "Deposit interest rate"}}]]
    second = [{"page": 2, "pages": 2}, [{"country": {"value": "India"}, "countryiso3code": "IND", "date": "2022",
                                            "value": 3.5, "indicator": {"id": "FR.INR.DPST", "value": "Deposit interest rate"}}]]
    responses.add(responses.GET, url, json=first, match=[responses.matchers.query_param_matcher({"format": "json", "per_page": 1000, "date": "2020:2024", "page": 1})])
    responses.add(responses.GET, url, json=second, match=[responses.matchers.query_param_matcher({"format": "json", "per_page": 1000, "date": "2020:2024", "page": 2})])
    rows = collect_worldbank(["FR.INR.DPST"], countries=["IND"], start_date="2020", end_date="2024")
    assert [row.observation_date for row in rows] == ["2021-01-01", "2022-01-01"]
    assert rows[0].country_code == "IND"
