# DataRabbit · Global Rates

**A source-aware toolkit for official interest-rate time series.**

DataRabbit collects, validates and publishes rate observations with their source identifiers and reuse conditions attached. The project includes a Python collection package, a static analysis dashboard, and GitHub Actions for data checks and site deployment. It does not require a hosted database or server.

> **Coverage is evidence-led.** A source is listed as planned until a collector has returned real observations and its redistribution terms have been reviewed. Empty results are reported as empty; they are never filled with estimates.

## What is here

| Area | Current state |
| --- | --- |
| Shared observation schema, validation and revision-aware storage | Implemented |
| BIS central bank policy rates | Implemented; three live requests returned HTTP 503 |
| World Bank interest-rate indicators | Live fetch verified; sample observations remain gated pending indicator-level redistribution review |
| ECB and central-bank adapters | Partial live checks returned sample rows; source-specific collection and storage limits are documented below |
| FRED | Adapter implemented; API key and per-series redistribution review required |
| Historical observations | 7,656 ECB policy-rate observations, 2020-01-01 through 2026-12-26; details are shown in the dashboard |
| Dashboard | Static country, source, category and series filters; rate chart, summary metrics and CSV export |
| Daily GitHub Actions workflow | Added; scheduled runs are gated off until source checks pass |

This status table is intentionally conservative. Source availability is not the same as confirmed country coverage.

## Investor overview

DataRabbit is an early product prototype exploring a source-aware data and analysis layer for global interest rates. Current public evidence is a live static dashboard with 7,739 attributed observations across the Euro area and United Kingdom, plus the collector and rights-gating code in this repository. The planned commercial paths are research workspaces, API access and governed enterprise feeds; these remain hypotheses until validated with design partners.

The [investor brief](https://auchit-sawai.github.io/DataRabbit/investors.html) lays out the angel funding thesis and what an initial round could accelerate. It does not make claims about customers, revenue, market size or forecasts.

## Architecture

```text
official endpoints
      ↓
isolated source collectors ── source registry + licence gate
      ↓
normalised observations ──── validation + provenance
      ↓
revision-aware CSV / JSON ── coverage report + checksums
      ↓
GitHub repository (source, metadata, and only permitted datasets)
```

The collection engine is the single entry point. Each collector can fail independently. Storage is deterministic and leaves unchanged observations untouched.

## Data categories

The schema supports central-bank policy rates, overnight and benchmark rates, deposit and savings rates, fixed-term deposits, commercial lending, mortgages, government yields and money-market rates. An empty category means no confirmed data has been collected for it.

## Quick start

The [Global Rates dashboard](https://auchit-sawai.github.io/DataRabbit/) reads the coverage catalog and permitted observations published with this repository. The [investor overview](https://auchit-sawai.github.io/DataRabbit/investors.html) summarizes the current prototype and angel funding thesis.

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -e ".[test]"
python -m global_rates.scripts.collect_all --source bis --dry-run
python -m global_rates.scripts.collect_all --validate-only
```

For FRED, add `FRED_API_KEY` to the repository's GitHub Actions secrets or your local environment. Never place it in a file or command line. FRED series are not written to repository data unless that series' terms permit redistribution.

## Repository layout

```text
global_rates/
  config/sources.yaml       source endpoints, terms, status, and collection method
  data/raw/                 source payloads only where source terms permit
  data/processed/           normalised, attributed CSV and JSON observations
  data/metadata/            revisions, checksums, and collection summaries
  data/coverage/            generated machine and human coverage reports
  collectors/               one adapter per source family
  scripts/collect_all.py    collection entry point
docs/                       architecture, source research, and implementation record
```

## Files and API usage

Processed outputs use UTF-8 CSV and JSON. Files are partitioned by source, category, country and year, for example:

```text
global_rates/data/processed/bis/central_bank_policy/USA/2026.csv
global_rates/data/processed/worldbank/deposit/IND/2025.json
global_rates/data/coverage/coverage.json
global_rates/data/coverage/coverage.md
```

Those paths are examples of the layout; they do not claim that observations currently exist there. Consumers should read the source and licence fields from every record and follow the linked source terms.

## Collection and updates

The command supports all sources or one source, category selection, date bounds, backfill, validation-only and dry-run modes. A daily GitHub Actions workflow will only be enabled after endpoint and data-licence checks are complete. It will not assume every publisher releases data daily. The FRED secret is read from the process environment and is never written to artifacts.

## Add a source

1. Add its official endpoint, formats, authentication and terms to `global_rates/config/sources.yaml`.
2. Review each dataset's redistribution rights, including any upstream third-party data.
3. Implement an isolated collector that preserves source IDs, dates, missing values and original values.
4. Add mocked parser and failure-recovery tests.
5. Run a real, low-volume connectivity check and confirm source coverage before changing the status to active.

## Licensing and limitations

The repository's source code does not grant rights over collected datasets. Each source and, where required, each series has its own terms. The BIS permits reproduction of its statistics with attribution but separately constrains use of its API. World Bank reuse is generally CC BY 4.0 unless the data or indicator metadata says otherwise. ECB public statistics may be reused with attribution and without modifying the statistics; third-party material is excluded. Bank of England Database data is available under the UK Open Government Licence v3.0, with selected exchange-rate and third-party series excluded. FRED requires an API key and puts responsibility for third-party series rights on the user. RBI's DBIE offers downloads, but the material reviewed so far does not establish blanket redistribution permission.

No dataset is committed until its applicable terms have been recorded and checked. No software licence is declared for this source repository: public visibility does not grant code reuse rights. Please see [the source review](docs/source-research.md) and [the architecture assessment](docs/architecture.md).

DataRabbit is an independent project. It is not endorsed by the BIS, World Bank, ECB, Federal Reserve Bank of St. Louis, RBI or any other source institution.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for local setup, source rights gates and contribution guidance. The current commercialization checkpoints are in [commercial readiness](docs/commercial-readiness.md).

