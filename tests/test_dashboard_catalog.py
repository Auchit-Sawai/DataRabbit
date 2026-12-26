import json

from global_rates.coverage import write_catalog


def test_catalog_indexes_saved_partitions(tmp_path):
    data_root = tmp_path / "data"
    partition = data_root / "processed" / "ecb" / "central_bank_policy" / "UNK" / "2026.json"
    partition.parent.mkdir(parents=True)
    partition.write_text(json.dumps([
        {"source_id": "ecb", "country_code": None, "country_name": "Euro area",
         "rate_category": "central_bank_policy", "rate_identifier": "DFR",
         "rate_name": "Deposit facility rate", "currency": "EUR", "observation_date": "2026-01-01"},
        {"source_id": "ecb", "country_code": None, "country_name": "Euro area",
         "rate_category": "central_bank_policy", "rate_identifier": "DFR",
         "rate_name": "Deposit facility rate", "currency": "EUR", "observation_date": "2026-02-01"},
    ]), encoding="utf-8")

    catalog = write_catalog(data_root)

    assert catalog["dataset_count"] == 1
    assert catalog["observation_count"] == 2
    assert catalog["datasets"][0]["path"] == "processed/ecb/central_bank_policy/UNK/2026.json"
    assert catalog["datasets"][0]["latest_date"] == "2026-02-01"


def test_empty_catalog_is_explicit(tmp_path):
    catalog = write_catalog(tmp_path / "data")

    assert catalog == {"schema_version": 1, "dataset_count": 0, "observation_count": 0, "datasets": []}
