<p align="center"><a href="https://auchit-sawai.github.io/DataRabbit/"><img src="web/assets/preview.png" alt="DataRabbit overview: policy rate changes by central bank" width="860"></a></p>

# DataRabbit

**The world's interest rates in one place, from official sources.**

[Open the dashboard](https://auchit-sawai.github.io/DataRabbit/) · [Weekly brief](https://auchit-sawai.github.io/DataRabbit/brief/) · [API](https://auchit-sawai.github.io/DataRabbit/docs.html) · [For investors](https://auchit-sawai.github.io/DataRabbit/investors.html) · [Sources and terms](docs/source-research.md)

## What you can do

| View | What it answers |
| --- | --- |
| **Overview** | Who is raising or cutting, by how much, and how the rate compares with inflation |
| **Compare** | How any six rates moved together, as levels, changes or gaps, with a shareable link, an embed code and CSV export |
| **Yield curves** | What the US and euro area curves looked like on any day, and when they inverted |
| **Borrowing** | What households, companies and governments across Europe pay, and what savers earn |
| **Economy pages** | One country's policy rate, inflation and past rate cycles |
| **Rates by country** | A readable page for each of 59 economies, no JavaScript needed |
| **Weekly brief** | The week's rate moves, real rates and long yields, written from the data |
| **Data** | Every series, its source code, its status, its reuse terms and a download |

Star an economy to pin it to the overview. Follow rate moves in any feed reader with [`feed.xml`](https://auchit-sawai.github.io/DataRabbit/feed.xml).

## Coverage

As of 27 December 2026: 900,510 published observations in 214 series, covering 63 economies.

| Data | Source | History |
| --- | --- | --- |
| Policy rates, 38 current and 11 historical | BIS | Up to 1945, daily |
| Consumer price inflation, 63 economies | BIS | Up to 1914, monthly |
| US Treasury par yield curve | U.S. Treasury | 1990, daily |
| Euro area AAA yield curve | ECB | 2004, daily |
| Mortgage, savings and business loan rates by country | ECB | 2000, monthly |
| 10-year government yields by country | ECB | Monthly |
| €STR, SONIA and UK gilt yields | ECB, Bank of England | Daily |

## Use the data

The files are static, need no key and allow direct loading:

```python
import pandas as pd
base = "https://auchit-sawai.github.io/DataRabbit/data/v1/"
us = pd.read_csv(base + "series/policy/US.csv", parse_dates=["date"])
```

- `latest.json`: the latest rate, inflation and direction for each central bank
- `index.json`: every series, with its source code, dates and terms
- `series/<type>/<area>.csv`: one series

Policy rate files keep the first value, each change and the latest value. The rate holds between rows.

## Run it locally

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -e ".[test]"
python -m global_rates.series.collect                 # refresh from the publishers
python -m global_rates.series.build --out public      # build the whole site
python -m http.server 8000 --directory public         # open http://localhost:8000
python -m pytest -q
node --test tests/js/*.test.js
```

## How it works

```text
BIS · ECB · Bank of England · US Treasury
        ↓  series/fetch.py     parse, keep values as published
        ↓  series/store.py     validate, refuse truncated files, log revisions
global_rates/data/series/*.csv + index.json
        ↓  series/build.py     data files, country pages, brief and feed, standard library only
GitHub Pages                   plain HTML, CSS and JavaScript, no framework
```

A daily GitHub Action refreshes the series, runs the tests and republishes the site. If one publisher is down, the others still update and the run is marked as failed.

The earlier per-observation collectors in `global_rates/collectors` remain for sources whose reuse terms are still under review. See the [module guide](global_rates/README.md).

## Limits

- BIS terms allow free use with attribution, but its statistics may not add a charge in a commercial product.
- Sources publish on their own schedules. Each table shows the date its data runs to.
- The euro area policy rate follows the main refinancing rate until 17 September 2024 and the deposit facility rate after.
- This is information, not investment advice. No publisher endorses this project.

## Licence

Copyright (c) 2026 Auchit Sawai. All rights reserved. You may read the code, use the website, load its data files and embed its charts. Any other use of the code needs written permission. See [LICENSE](LICENSE). Data, fonts and map shapes keep their own terms.
