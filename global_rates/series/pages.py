"""Static pages for search engines, feed readers and people without JavaScript.

Writes one page per economy, the weekly brief, an Atom feed and a sitemap.
"""

from __future__ import annotations

from datetime import date
from html import escape
from pathlib import Path

from global_rates.series.site import Steps, month_shift_day, shift_days, slug

SITE = "https://auchit-sawai.github.io/DataRabbit/"
THE = {"US": "the United States", "GB": "the United Kingdom", "XM": "the euro area", "PH": "the Philippines", "NL": "the Netherlands"}
MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")


def fmt_date(text: str) -> str:
    parts = text.split("-")
    return (f"{int(parts[2])} " if len(parts) == 3 else "") + f"{MONTHS[int(parts[1]) - 1]} {parts[0]}"


def rate(value: float) -> str:
    digits = 3 if abs(value * 100 - round(value * 100)) > 1e-6 else 2
    return f"{value:.{digits}f}%".replace("-", "−")


def points(value: float) -> str:
    return "0.00" if abs(value) < 0.005 else f"{value:+.2f}".replace("-", "−")


def join(names: list[str]) -> str:
    return names[0] if len(names) == 1 else f"{', '.join(names[:-1])} and {names[-1]}"


def called(area: str, names: dict) -> str:
    return THE.get(area, names[area])


def capital(text: str) -> str:
    return text[:1].upper() + text[1:]


def layout(depth: int, title: str, description: str, path: str, body: str, head: str = "") -> str:
    up = "../" * depth
    tabs = "".join(f'<a href="{up}index.html#{key}">{label}</a>' for key, label in
                   (("world", "Overview"), ("compare", "Compare"), ("curves", "Yield curves"), ("borrowing", "Borrowing"), ("data", "Data")))
    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>{escape(title)} | DataRabbit</title>
  <meta name="description" content="{escape(description)}">
  <link rel="canonical" href="{SITE}{path}">
  <meta property="og:title" content="{escape(title)}">
  <meta property="og:description" content="{escape(description)}">
  <meta property="og:url" content="{SITE}{path}">
  <meta property="og:image" content="{SITE}assets/preview.png">
  <link rel="alternate" type="application/atom+xml" title="Policy rate moves" href="{up}feed.xml">
  <link rel="icon" href="{up}assets/logo.svg" type="image/svg+xml">
  <link rel="stylesheet" href="{up}app.css">
  <script src="{up}js/theme.js"></script>{head}
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
  <header class="top"><div class="wrap">
    <a class="brand" href="{up}index.html"><img src="{up}assets/logo.svg" width="28" height="28" alt="">DataRabbit</a>
    <nav class="tabs" aria-label="Views">{tabs}</nav>
    <div class="top-end"><button class="icon-btn" id="theme" type="button" aria-label="Switch between light and dark"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="10" cy="10" r="7"/><path d="M10 3a7 7 0 0 1 0 14z" fill="currentColor"/></svg></button></div>
  </div></header>
  <main class="wrap" id="main">{body}</main>
  <footer><div class="wrap"><p>Source: BIS and other official publishers. None of them endorses this site. For information only, not investment advice.</p>
    <p class="links"><a href="{up}rates/index.html">All economies</a> <a href="{up}brief/index.html">Weekly brief</a> <a href="{up}docs.html">API</a> <a href="{up}feed.xml">Feed</a> <a href="{up}privacy.html">Privacy</a> <a href="{up}investors.html">Investors</a></p></div></footer>
</body>
</html>
"""


def step_chart(steps: Steps, start: str, end: str, label: str) -> str:
    """A 20-year step line drawn as SVG, so the page needs no script."""
    width, height, left, right, top, bottom = 1000, 300, 48, 12, 12, 28
    first, last = date.fromisoformat(start).toordinal(), date.fromisoformat(end).toordinal()
    rows = [(first, steps.at(start))] + [(date.fromisoformat(d).toordinal(), v) for d, v in zip(steps.dates, steps.values) if start < d <= end]
    low, high = min(0.0, *(v for _, v in rows)), max(v for _, v in rows)
    size = next(s for s in (0.25, 0.5, 1, 2, 5, 10, 20, 50, 100, 500) if (high - low) / s <= 6)
    bottom_value, top_value = (low // size) * size, -(-high // size) * size
    if top_value == bottom_value:
        top_value += size

    def x(day: int) -> float:
        return left + (day - first) / (last - first) * (width - left - right)

    def y(value: float) -> float:
        return top + (1 - (value - bottom_value) / (top_value - bottom_value)) * (height - top - bottom)

    parts = []
    tick = bottom_value
    while tick <= top_value + 1e-9:
        text = f"{tick:g}%".replace("-", "−")
        parts.append(f'<line class="{"grid" if tick else "zero"}" x1="{left}" x2="{width - right}" y1="{y(tick):.1f}" y2="{y(tick):.1f}"/>'
                     f'<text x="{left - 8}" y="{y(tick) + 4:.1f}" text-anchor="end">{text}</text>')
        tick += size
    years = range(int(start[:4]) + 1, int(end[:4]) + 1)
    for year in years:
        if year % (4 if len(years) > 12 else 2) == 0:
            parts.append(f'<text x="{x(date(year, 1, 1).toordinal()):.1f}" y="{height - 6}" text-anchor="middle">{year}</text>')
    line = f"M{x(rows[0][0]):.1f},{y(rows[0][1]):.1f}" + "".join(f"H{x(d):.1f}V{y(v):.1f}" for d, v in rows[1:]) + f"H{x(last):.1f}"
    return (f'<div class="chart static"><svg viewBox="0 0 {width} {height}" role="img" aria-label="{escape(label)}">{"".join(parts)}'
            f'<path class="ln" style="stroke:var(--s1)" d="{line}"/></svg></div>')


def economy_page(area: str, overview: dict, policy: dict, note: str = "") -> tuple[str, str]:
    names, member = overview["names"], area in overview["euro"]
    key = "XM" if member else area
    row = next(e for e in overview["economies"] if e["id"] == key)
    steps = Steps(list(zip(*policy[key])))
    name, place = names[area], called(area, names)
    since = max(steps.dates[0], month_shift_day(row["date"], -240))
    moves = [m for m in reversed(steps.moves())][:15]
    title = f"{name} interest rate: {rate(row['rate'])}"
    lead = f"The policy rate in {place} is {rate(row['rate'])}, set by the {row['bank'].removeprefix('The ')}."
    if member:
        lead = f"{capital(place)} uses the euro. The European Central Bank sets its policy rate, now {rate(row['rate'])}."
    if row["move"]:
        way = "raised" if row["move"]["to"] > row["move"]["from"] else "cut"
        lead += f" It was last {way} from {rate(row['move']['from'])} to {rate(row['move']['to'])} on {fmt_date(row['move']['date'])}."
    facts = [("12-month change", f"{points(row['change12m'])} points" if row["change12m"] is not None else "n/a")]
    if not member and row["inflation"] is not None:
        facts.append(("Inflation", f"{row['inflation']:.2f}% ({fmt_date(row['inflation_month'])})".replace("-", "−")))
        if row["real"] is not None:
            facts.append(("Rate after inflation", f"{row['real']:.2f}%".replace("-", "−")))
    facts += [("20-year rank", f"At or above {row['rank20y']}% of month-ends"), ("Data runs to", fmt_date(row["date"]))]
    table = "".join(f"<tr><td>{fmt_date(d)}</td><td>{rate(a)}</td><td>{rate(b)}</td><td class=\"{'up' if b > a else 'down'}\">{points(b - a)}</td></tr>" for d, a, b in moves)
    body = f"""
    <header class="page-head"><div><p class="small"><a href="../index.html">All economies</a></p><h1>{escape(name)} interest rate</h1><p>{escape(lead)}</p></div>
      <div class="controls"><a class="btn primary" href="../../index.html#economy-{area}">Open interactive chart</a><a class="btn" href="../../data/v1/series/policy/{key}.csv">Download CSV</a></div></header>
    <section class="card eco"><div class="big">{rate(row['rate'])}</div><dl class="facts">{''.join(f'<div><dt>{escape(k)}</dt><dd>{escape(v)}</dd></div>' for k, v in facts)}</dl></section>
    <section class="card"><div class="head"><h2>Policy rate since {since[:4]}</h2></div>{step_chart(steps, since, row['date'], f'{name} policy rate, {since[:4]} to {row["date"][:4]}')}</section>
    <section class="card"><div class="head"><div><h2>Recent changes</h2><p>Dates are when each rate took effect in the BIS series.{" " + escape(note) if note else ""}</p></div></div><div class="scroll"><table><thead><tr><th>Date</th><th>From</th><th>To</th><th>Points</th></tr></thead><tbody>{table}</tbody></table></div></section>"""
    path = f"rates/{slug(name)}/"
    return path, layout(2, title, lead, path, body)


def index_page(overview: dict) -> str:
    rows = {e["id"]: e for e in overview["economies"]}
    entries = sorted([(overview["names"][a], a, rows[a]) for a in rows] + [(overview["names"][a], a, rows["XM"]) for a in overview["euro"]])
    items = "".join(f'<li><a href="{slug(n)}/index.html"><span>{escape(n)}</span><b>{rate(e["rate"])}</b></a></li>' for n, _, e in entries)
    body = f"""<header class="page-head"><div><h1>Interest rates by country</h1><p>Current policy rates for {len(entries)} economies. Euro members share the European Central Bank rate.</p></div></header>
    <section class="card"><ul class="directory">{items}</ul></section>"""
    return layout(1, "Interest rates by country", f"Current central bank policy rates for {len(entries)} economies, from official BIS data.", "rates/", body)


def brief(overview: dict, curves: dict) -> dict:
    """The facts behind the weekly brief, kept apart from the markup so they can be tested."""
    as_of, names = overview["as_of"], overview["names"]
    start = shift_days(as_of, -6)
    week = [m for m in overview["feed"] if start <= m["date"] <= as_of]
    ups, downs = ([called(m["id"], names) for m in week if (m["to"] > m["from"]) == rising] for rising in (True, False))
    lines = [capital(f"{join(group)} {verb} rates") for group, verb in ((ups, "raised"), (downs, "cut")) if group]
    current = [e for e in overview["economies"] if e["real"] is not None]
    market = []
    for area, label in (("US", "US Treasury"), ("XM", "Euro area AAA")):
        if area not in curves:
            continue
        curve = curves[area]
        dates, column = curve["dates"], curve["tenors"].index("10Y")
        series = [(d, r[column]) for d, r in zip(dates, curve["rows"]) if r[column] is not None]

        def at(day: str) -> float:
            return [v for d, v in series if d <= day][-1]
        last = series[-1][0]
        market.append({"label": label, "date": last, "now": series[-1][1], "week": series[-1][1] - at(shift_days(last, -7)),
                       "year": series[-1][1] - at(month_shift_day(last, -12))})
    return {"start": start, "end": as_of, "moves": week, "headline": ". ".join(lines) or "No central bank moved rates",
            "highest": sorted(current, key=lambda e: -e["real"])[:5], "lowest": sorted(current, key=lambda e: e["real"])[:5],
            "summary": overview["summary"], "breadth": overview["breadth"][-1], "previous": overview["breadth"][-4], "market": market}


def brief_page(facts: dict, names: dict) -> str:
    period = f"{fmt_date(facts['start'])} to {fmt_date(facts['end'])}"
    moves = "".join(f"<tr><td><a href=\"../rates/{slug(names[m['id']])}/index.html\">{escape(names[m['id']])}</a></td><td>{fmt_date(m['date'])}</td><td>{rate(m['from'])}</td><td><b>{rate(m['to'])}</b></td><td class=\"{'up' if m['to'] > m['from'] else 'down'}\">{points(m['to'] - m['from'])}</td></tr>" for m in facts["moves"])
    moves = f'<div class="scroll"><table><thead><tr><th>Economy</th><th>Date</th><th>From</th><th>To</th><th>Points</th></tr></thead><tbody>{moves}</tbody></table></div>' if moves else "<p>No policy rate changed in this period.</p>"

    def real(rows):
        return "".join(f"<tr><td>{escape(e['name'])}</td><td>{rate(e['rate'])}</td><td>{e['inflation']:.2f}%</td><td><b>{e['real']:.2f}%</b></td></tr>".replace("-", "−") for e in rows)
    head = "<thead><tr><th>Economy</th><th>Rate</th><th>Inflation</th><th>After inflation</th></tr></thead>"
    market = "".join(f"<tr><td>{m['label']} 10-year</td><td>{fmt_date(m['date'])}</td><td><b>{m['now']:.2f}%</b></td><td class=\"{'up' if m['week'] > 0.005 else 'down' if m['week'] < -0.005 else ''}\">{points(m['week'])}</td><td class=\"{'up' if m['year'] > 0.005 else 'down' if m['year'] < -0.005 else ''}\">{points(m['year'])}</td></tr>" for m in facts["market"])
    s, now, then = facts["summary"], facts["breadth"], facts["previous"]
    body = f"""
    <header class="page-head"><div><p class="small muted">Weekly brief, {period}</p><h1>{escape(facts['headline'])}</h1>
      <p>{s['hiking']} central banks are in a raising phase, {s['cutting']} are cutting and {s['hold']} are on hold. {now['up']} of {now['total']} rates are higher than three months ago, against {then['up']} of {then['total']} in the reading for {fmt_date(then['month'])}.</p></div>
      <div class="controls"><a class="btn" href="../feed.xml">Follow the feed</a></div></header>
    <section class="card"><div class="head"><h2>Rate moves</h2></div>{moves}</section>
    <div class="halves"><section class="card"><div class="head"><div><h2>Tightest after inflation</h2><p>Policy rate minus the latest inflation.</p></div></div><div class="scroll"><table>{head}<tbody>{real(facts['highest'])}</tbody></table></div></section>
    <section class="card"><div class="head"><div><h2>Loosest after inflation</h2><p>Policy rate minus the latest inflation.</p></div></div><div class="scroll"><table>{head}<tbody>{real(facts['lowest'])}</tbody></table></div></section></div>
    <section class="card"><div class="head"><h2>Long-term yields</h2></div><div class="scroll"><table><thead><tr><th>Market</th><th>Date</th><th>Yield</th><th>Week, points</th><th>Year, points</th></tr></thead><tbody>{market}</tbody></table></div></section>
    <p class="fine">Written by the site from the published figures each time the data updates. It covers the seven days to the latest BIS policy rate, so a more recent decision may be missing.</p>"""
    return layout(1, f"Weekly rates brief, {period}", f"{facts['headline']}. Policy rate moves, real rates and long-term yields for {period}.", "brief/", body)


def feed(overview: dict) -> str:
    names = overview["names"]
    entries = "".join(f"""
  <entry>
    <id>tag:auchit-sawai.github.io,2026:datarabbit/policy/{m['id']}/{m['date']}</id>
    <title>{escape(names[m['id']])}: policy rate {'raised' if m['to'] > m['from'] else 'cut'} to {rate(m['to'])}</title>
    <link href="{SITE}rates/{slug(names[m['id']])}/"/>
    <updated>{m['date']}T00:00:00Z</updated>
    <summary>{points(m['to'] - m['from'])} points, from {rate(m['from'])}. Effective {fmt_date(m['date'])}. Source: BIS.</summary>
  </entry>""" for m in overview["feed"][:50])
    return f"""<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <id>{SITE}feed.xml</id>
  <title>DataRabbit policy rate moves</title>
  <link rel="self" href="{SITE}feed.xml"/>
  <link href="{SITE}"/>
  <updated>{overview['as_of']}T00:00:00Z</updated>
  <author><name>DataRabbit</name></author>{entries}
</feed>
"""


def write_pages(out: Path, files: dict) -> int:
    overview, policy = files["app/overview.json"], files["app/policy.json"]
    notes = {s["area"]: s.get("note") or "" for s in files["v1/index.json"]["series"] if s["category"] == "policy"}
    pages = dict(economy_page(area, overview, policy, notes["XM" if area in overview["euro"] else area]) for area in [e["id"] for e in overview["economies"]] + list(overview["euro"]))
    pages["rates/"] = index_page(overview)
    pages["brief/"] = brief_page(brief(overview, files["app/curves.json"]), overview["names"])
    for path, text in pages.items():
        target = out / path / "index.html"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text, encoding="utf-8")
    (out / "feed.xml").write_text(feed(overview), encoding="utf-8")
    urls = ["", "investors.html", "docs.html", "privacy.html", *sorted(pages)]
    (out / "sitemap.xml").write_text('<?xml version="1.0" encoding="utf-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
                                     + "".join(f"<url><loc>{SITE}{u}</loc></url>" for u in urls) + "</urlset>\n", encoding="utf-8")
    return len(pages)
