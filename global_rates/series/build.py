"""Build the complete website into one folder.

    python -m global_rates.series.build --out public
"""

from __future__ import annotations

import argparse
import shutil
from pathlib import Path

from global_rates.series.pages import write_pages
from global_rates.series.site import write

WEB = Path(__file__).resolve().parents[2] / "web"


def build_site(out: Path) -> int:
    shutil.copytree(WEB, out, dirs_exist_ok=True)
    return write_pages(out, write(out / "data"))


def main() -> int:
    cli = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    cli.add_argument("--out", type=Path, default=Path("public"))
    out = cli.parse_args().out
    print(f"built {build_site(out)} pages and the dashboard in {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
