import re
import xml.etree.ElementTree as ET
from html.parser import HTMLParser

import pytest

from global_rates.series import pages, site
from global_rates.series.build import build_site

ATOM = "{http://www.w3.org/2005/Atom}"


@pytest.fixture(scope="module")
def built(tmp_path_factory):
    out = tmp_path_factory.mktemp("public")
    build_site(out)
    return out


class Links(HTMLParser):
    def __init__(self, text):
        super().__init__()
        self.found = []
        self.feed(text)

    def handle_starttag(self, tag, attrs):
        self.found += [value for key, value in attrs if key in {"href", "src"} and value]


def test_slug():
    assert [site.slug(n) for n in ("United States", "Türkiye", "Hong Kong SAR")] == ["united-states", "turkiye", "hong-kong-sar"]


def test_slugs_are_unique():
    slugs = site.build()["app/overview.json"]["slugs"]
    assert len(set(slugs.values())) == len(slugs)


def test_states_compare_with_the_same_publisher():
    def meta(last, frequency="monthly"):
        return {"source": "bis", "category": "policy", "frequency": frequency, "last": last}
    states = [s["state"] for s in site.add_states([meta("2026-10"), meta("2026-08"), meta("2026-07"), meta("2025-10"), meta("2025-09")])]
    assert states == ["current", "current", "late", "late", "ended"]
    states = [s["state"] for s in site.add_states([meta("2026-12-20", "daily"), meta("2026-10-01", "daily"), meta("1998-12-31", "daily")])]
    assert states == ["current", "late", "ended"]


def test_every_local_link_works(built):
    missing = []
    for page in built.rglob("*.html"):
        base = built if page.name == "404.html" else page.parent
        for link in Links(page.read_text(encoding="utf-8")).found:
            path = re.split(r"[?#]", link)[0]
            if path and not re.match(r"[a-z]+:|/", path) and not (base / path).exists():
                missing.append((page.relative_to(built).as_posix(), link))
    assert missing == []


def test_feed_and_sitemap_are_valid(built):
    feed = ET.parse(built / "feed.xml").getroot()
    ids = [e.findtext(f"{ATOM}id") for e in feed.iter(f"{ATOM}entry")]
    assert ids and len(ids) == len(set(ids))
    for node in ET.parse(built / "sitemap.xml").getroot().iter("{http://www.sitemaps.org/schemas/sitemap/0.9}loc"):
        path = node.text.removeprefix(pages.SITE)
        assert (built / path / "index.html").exists() if path.endswith("/") or not path else (built / path).exists()


def test_economy_page_states_the_published_rate(built):
    overview = site.build()["app/overview.json"]
    for row in overview["economies"]:
        text = (built / "rates" / overview["slugs"][row["id"]] / "index.html").read_text(encoding="utf-8")
        assert f'<div class="big">{pages.rate(row["rate"])}</div>' in text


def test_brief_covers_one_week_and_ranks_real_rates():
    files = site.build()
    overview = files["app/overview.json"]
    facts = pages.brief(overview, files["app/curves.json"])
    assert all(facts["start"] <= m["date"] <= facts["end"] for m in facts["moves"])
    assert len(facts["moves"]) == sum(facts["start"] <= m["date"] for m in overview["feed"])
    assert facts["highest"][0]["real"] == max(e["real"] for e in overview["economies"] if e["real"] is not None)


def test_brief_says_so_when_nothing_moved():
    files = site.build()
    quiet = {**files["app/overview.json"], "feed": []}
    facts = pages.brief(quiet, {})
    assert facts["headline"] == "No central bank moved rates"
    assert "No policy rate changed" in pages.brief_page(facts, quiet["names"])


def test_euro_pages_explain_the_2024_definition_change(built):
    for name in ("euro-area", "france"):
        assert "deposit facility" in (built / "rates" / name / "index.html").read_text(encoding="utf-8")
