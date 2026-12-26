# Architecture assessment and implementation plan

## Starting state

No existing DataRabbit codebase was available to assess. The project started from an empty tree: no language, collectors, currency or economic modules, database, API, dependencies, tests, or workflows existed. Therefore this is a greenfield module, not a rewrite of an existing application.

## Proposed architecture

- **Registry:** `global_rates/config/sources.yaml` records source IDs, official endpoints, authentication, categories, frequency, rights, adapter and verified status. Terms are data, not inferred from endpoint accessibility.
- **Adapters:** independent Python collectors use a shared HTTP layer and return the common observation schema. A failure in one adapter does not stop other sources.
- **Schema:** observations preserve the source's series ID and original value, record units and dates explicitly, and represent missing values as null.
- **Storage:** partition processed CSV/JSON by source/category/country/year. Compare stable observation keys before writing, retain superseded values in a revision ledger, and create checksums for actual output changes.
- **Coverage:** derive counts and date spans from collected records and report source failures and licensing blocks separately. Planned coverage is not counted as confirmed coverage.
- **Automation:** a daily workflow will run only after source verification. It will use a lock, least-privilege `contents: write`, avoid no-op commits, and read API credentials from GitHub Secrets.
- **Distribution:** source code, registry, docs, reports, and only permitted observations live in GitHub. A static dashboard is built from the saved coverage catalog and observations; it has no database or server-side API.

## Reusable components

There were no reusable DataRabbit components in the new repository. The implementation establishes shared request, schema, validation, storage, coverage and CLI components for future adapters.

## Source assessment

The source matrix and official endpoints are in [source research](source-research.md). The most directly reusable global series is BIS central bank policy rates. World Bank API indicators add annual deposit/lending/spread series, but their metadata points to IMF sources, so indicator-level redistribution needs review. ECB provides a documented SDMX API and reuse policy. FRED has an API but requires a key and per-series rights review. RBI currently provides browsable/downloadable DBIE data; the reviewed official material does not confirm a general machine API or blanket redistribution rights.

## Roadmap

1. Register official sources and record their data/API terms.
2. Establish the schema, validation, revision storage and report formats.
3. Implement and test BIS policy-rate parsing.
4. Implement World Bank pagination and metadata-aware rate series.
5. Add ECB SDMX and gate data by its reuse rules.
6. Add FRED using `FRED_API_KEY`, per-series rights checks and the required disclaimer.
7. Add official direct-bank adapters where endpoints and terms are confirmed; keep RBI manual or pending until its API and reuse terms are verified.
8. Run historical backfills only for datasets that pass redistribution checks.
9. Add the scheduled workflow after real endpoint checks.
10. Generate coverage reports, finish tests and update this assessment with evidence.

## Current product evidence ? 2026-12-26

- The public dashboard reads a generated catalog and source registry from static JSON and displays only committed observations.
- The public snapshot contains 7,739 observations across the Euro area and United Kingdom: three ECB daily policy rates and one Bank of England monthly Bank Rate series.
- The dashboard supports source, country/area, category, exact-series and date-window filters; charting; per-series summary metrics; source links; and CSV export.
- Rights status is visible beside source coverage. Sources with unresolved redistribution terms remain gated from published records.
- Scheduled collection is still gated. The manual update workflow remains the current operating path.

The source matrix, live-check record and rights basis are documented in [source research](source-research.md). Commercial use cases and pricing remain hypotheses; no customer or revenue evidence has been published.

