"""Small retrying HTTP client shared by source adapters."""

from __future__ import annotations

import time
from typing import Any

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry


def make_session() -> requests.Session:
    retry = Retry(
        total=4,
        connect=4,
        read=3,
        status=4,
        backoff_factor=0.5,
        status_forcelist=(429, 500, 502, 503, 504),
        allowed_methods=frozenset({"GET", "HEAD"}),
        respect_retry_after_header=True,
        raise_on_status=False,
    )
    session = requests.Session()
    adapter = HTTPAdapter(max_retries=retry, pool_connections=4, pool_maxsize=4)
    session.mount("https://", adapter)
    session.mount("http://", adapter)
    session.headers.update({"User-Agent": "DataRabbit-Global-Rates/0.1 (+https://github.com/Auchit-Sawai/DataRabbit)"})
    return session


def get_json(url: str, *, params: dict[str, Any] | None = None, timeout: tuple[int, int] = (10, 45)) -> Any:
    response = make_session().get(url, params=params, timeout=timeout)
    response.raise_for_status()
    return response.json()


def get_text(url: str, *, params: dict[str, Any] | None = None, timeout: tuple[int, int] = (10, 45)) -> str:
    response = make_session().get(url, params=params, timeout=timeout)
    response.raise_for_status()
    return response.text
