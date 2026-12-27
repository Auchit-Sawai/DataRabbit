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

## Series layer, added 27 December 2026

The first dashboard loaded one JSON object of about 20 fields per observation, which came to 11 MB for four series. The `global_rates/series` package replaces it as the dashboard's source:

- One CSV per series holds the values as published. Metadata sits once in `index.json`.
- Policy rates are stored as changes, because a rate holds between decisions. This keeps 49 daily series back to 1945 in about 600 KB.
- `store.save` refuses a file that is more than 10% shorter than the one it replaces, and logs changed history.
- `site.py` builds the public data files and all derived figures in Python, where they are tested. The browser only draws.
- `pages.py` writes a static page per economy, the weekly brief, the Atom feed and the sitemap. `build.py` puts the whole site in one folder.
- The dashboard is plain ES modules with no build step or third-party code.

BIS data comes from its bulk download files. The BIS API returned HTTP 503 on 26 and 27 December 2026.
