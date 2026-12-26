# Global Rates module

This package collects official interest-rate series into one provenance-preserving schema. It is designed for repeatable historical backfills, small incremental requests and GitHub-hosted CSV/JSON files.

## Run it

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -e ".[test]"
python -m global_rates.scripts.collect_all --source bis --dry-run
python -m global_rates.scripts.collect_all --source worldbank --country IND --start-date 2020 --end-date 2024 --dry-run
python -m global_rates.scripts.collect_all --validate-only
```

Use `--backfill` to request full available history. `--incremental` re-requests each saved series' latest date so source revisions can be detected. The default country coverage comes from `config/series.yaml`; `--country` can limit World Bank requests. `--dry-run` fetches and validates without writing observations.

## Data model and outputs

Every observation carries the institution/source, original series identifier, original value, country/currency where known, category, unit, observation date, frequency, source URL and licence note. Missing or suppressed values remain null. Data is partitioned by source, category, ISO alpha-3 code and year, with matching CSV and JSON exports:

```text
global_rates/data/processed/<source>/<category>/<country>/<year>.csv
global_rates/data/processed/<source>/<category>/<country>/<year>.json
global_rates/data/metadata/revisions/<source>.jsonl
global_rates/data/coverage/coverage.json
global_rates/data/coverage/coverage.md
```

An existing observation is keyed by source, series and date. A changed value moves the prior record to the revision ledger. Identical values do not churn collection timestamps or files.

## Configuring rates

- `config/sources.yaml` holds source URLs, access requirements, update cadence, geographic/category scope, reuse conditions and status.
- `config/series.yaml` holds exact provider series keys. Add a key only after checking it in the institution's own catalogue or availability API.
- Source terms are independent of the package's source-code licence. The collector blocks World Bank rate output until the upstream IMF indicator rights are reviewed, blocks FRED series unless marked `verified_allowed`, and leaves Bank of Canada output behind a rights review.

Current adapters: BIS SDMX, World Bank Indicators API v2, ECB SDMX CSV, FRED observations, Bank of Canada Valet JSON and Bank of England IADB CSV. RBI remains pending because the reviewed public DBIE material did not confirm a general API and blanket redistribution permission. See [source research](../docs/source-research.md).

## Automation

The workflow at `.github/workflows/global_rates_daily.yml` has a daily UTC schedule and a manual dispatch. Scheduled collection requires the repository variable `GLOBAL_RATES_ENABLE_SCHEDULED_COLLECTION=true`; it remains off until the live checks and rights reviews are complete. FRED keys belong in the repository secret `FRED_API_KEY`. The workflow commits only data and coverage changes and skips no-op commits.

DataRabbit currently has no committed observations. Coverage counts only actual files under `data/processed`; a registered source is not reported as covered.
