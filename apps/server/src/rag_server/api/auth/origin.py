from collections.abc import Collection

from fastapi import Request

FETCH_SITE_HEADER = "sec-fetch-site"
ORIGIN_HEADER = "origin"
SAME_SITE_FETCHES = frozenset({"same-origin", "none"})


def is_same_origin_request(request: Request, trusted_origins: Collection[str]) -> bool:
    fetch_site = request.headers.get(FETCH_SITE_HEADER)
    if fetch_site is not None:
        return fetch_site in SAME_SITE_FETCHES
    origin = request.headers.get(ORIGIN_HEADER)
    return origin is None or origin in trusted_origins
