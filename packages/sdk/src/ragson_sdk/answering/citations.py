import re

CITATION_PATTERN = re.compile(r"\[([^\[\]]*?[^\[\]\s]\.[A-Za-z][A-Za-z0-9]{0,7})\]")


def strip_citations(text: str) -> str:
    return CITATION_PATTERN.sub(" ", text)


def extract_cited_paths(text: str) -> list[str]:
    return list(dict.fromkeys(path.strip() for path in CITATION_PATTERN.findall(text)))
