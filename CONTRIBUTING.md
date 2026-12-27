# Contributing to DataRabbit

Thanks for helping improve the Global Rates prototype. Keep changes small, evidence-backed and reproducible.

## Before adding a data source

1. Use the publisher's official catalogue to identify exact series IDs and definitions.
2. Record the official endpoint, frequency, geography, update behaviour and applicable reuse terms in `global_rates/config/sources.yaml`.
3. Review series-level and upstream third-party rights. A successful download is not permission to redistribute.
4. Add observations only after the reuse status is cleared. Preserve source values, source URLs, source series IDs and attribution in the output.
5. Add parser and failure-path coverage using fixtures. Do not add API keys, credentials or private data to the repository.

## Local development

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -e ".[test]"
python -m global_rates.scripts.collect_all --validate-only
py -m pytest -q
node --test tests/js/*.test.js
```

Live collection is unnecessary for parser or dashboard changes. Use mocked responses and existing committed records where possible. Never put credentials in command arguments or tracked files.

## Dashboard changes

The site is static and is built by `python -m global_rates.series.build --out public`. Put calculations in `global_rates/series/site.py` with a test, and page templates in `global_rates/series/pages.py`, and keep `web/js` for drawing. Orange means higher and blue means lower everywhere.

## Licensing

The code is all rights reserved, as set out in [LICENSE](LICENSE). Data source permissions are separate and are described in the source register and research notes. Do not change the software licence or change a dataset's reuse status without an explicit owner decision and source evidence.

