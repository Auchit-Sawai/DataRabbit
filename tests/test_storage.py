import json
from pathlib import Path

import pytest

from global_rates.schema import Observation
from global_rates.storage import save_observations


def row(value: float, collected: str = "2026-01-01T00:00:00+00:00") -> Observation:
    return Observation("India", "IND", "INR", "RBI", "central_bank", "central_bank_policy", "repo",
                       "Repo rate", value, "percent", "2025-01-01", None, None, collected,
                       "Test source", "test", "https://example.test", "repo", "daily", "test", str(value))


def test_storage_is_idempotent_and_keeps_revisions(tmp_path: Path):
    result = save_observations([row(6.5)], tmp_path)
    assert result["new"] == 1
    result = save_observations([row(6.5, "2026-01-02T00:00:00+00:00")], tmp_path)
    assert result["unchanged"] == 1
    file = tmp_path / "processed/test/central_bank_policy/IND/2025.json"
    saved = json.loads(file.read_text(encoding="utf-8"))[0]
    assert saved["collection_timestamp"] == "2026-01-01T00:00:00+00:00"
    result = save_observations([row(6.25, "2026-01-03T00:00:00+00:00")], tmp_path)
    assert result["revised"] == 1
    revisions = tmp_path / "metadata/revisions/test.jsonl"
    assert "6.5" in revisions.read_text(encoding="utf-8")


def test_restricted_data_cannot_be_saved(tmp_path: Path):
    with pytest.raises(PermissionError):
        save_observations([row(1.0)], tmp_path, redistribution_allowed=False)
