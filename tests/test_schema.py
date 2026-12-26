from global_rates.schema import parse_number, validate_observation


def test_missing_values_are_not_zero():
    assert parse_number(None) is None
    assert parse_number("..") is None
    assert parse_number("") is None
    assert parse_number("0") == 0.0


def test_invalid_date_and_infinite_rate_are_rejected():
    row = {
        "institution_type": "central_bank", "rate_category": "policy", "rate_identifier": "x",
        "rate_name": "policy rate", "rate_value": float("inf"), "unit": "percent",
        "observation_date": "2024-13-01", "collection_timestamp": "2026-01-01T00:00:00+00:00",
        "source_name": "Source", "source_id": "test", "source_url": "https://example.test",
        "source_series_id": "x", "licence": "test",
    }
    errors = validate_observation(row)
    assert any("finite number" in error for error in errors)
    assert any("ISO date" in error for error in errors)
