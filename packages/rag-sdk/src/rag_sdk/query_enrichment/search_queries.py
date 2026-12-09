from collections.abc import Iterable


def distinct_search_queries(search_queries: Iterable[str]) -> tuple[str, ...]:
    """Drops blank and repeated queries, case-insensitive: a repeat weighs twice in fusion."""
    seen_queries: set[str] = set()
    distinct_queries: list[str] = []
    for search_query in search_queries:
        cleaned_query = search_query.strip()
        query_key = cleaned_query.casefold()
        if not cleaned_query or query_key in seen_queries:
            continue
        seen_queries.add(query_key)
        distinct_queries.append(cleaned_query)
    return tuple(distinct_queries)
