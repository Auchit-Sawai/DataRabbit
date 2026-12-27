"""Publishers behind the series layer, with the reuse terms each value travels under."""

SOURCES = {
    "bis": {
        "name": "Bank for International Settlements",
        "short": "BIS",
        "covers": "Central bank policy rates and consumer price inflation",
        "url": "https://data.bis.org/bulkdownload",
        "terms_url": "https://data.bis.org/help/legal",
        "attribution": "Source: BIS",
        "terms": "Free use with BIS cited. In a commercial product, BIS statistics may not add any charge for users.",
    },
    "ecb": {
        "name": "European Central Bank",
        "short": "ECB",
        "covers": "Euro area yield curve, €STR, bank lending and deposit rates, 10-year government yields",
        "url": "https://data.ecb.europa.eu/",
        "terms_url": "https://www.ecb.europa.eu/stats/ecb_statistics/governance_and_quality_framework/html/usage_policy.en.html",
        "attribution": "Source: ECB statistics",
        "terms": "Free commercial and non-commercial reuse, with the source quoted and statistics unmodified.",
    },
    "boe": {
        "name": "Bank of England",
        "short": "BoE",
        "covers": "SONIA and gilt par yields",
        "url": "https://www.bankofengland.co.uk/boeapps/database/",
        "terms_url": "https://www.bankofengland.co.uk/legal",
        "attribution": "SONIA data licensed under the Open Government Licence v3.0 and copyright the Governor and Company of the Bank of England",
        "terms": "UK Open Government Licence v3.0. Some exchange-rate series are excluded; none are used here.",
    },
    "ust": {
        "name": "U.S. Department of the Treasury",
        "short": "US Treasury",
        "covers": "Daily Treasury par yield curve",
        "url": "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve",
        "terms_url": "https://www.usa.gov/government-copyright",
        "attribution": "Source: U.S. Department of the Treasury",
        "terms": "U.S. Government work, not subject to copyright in the United States.",
    },
}
