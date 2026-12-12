import re

VERSION_PATTERN = re.compile(r"(?<![A-Za-z])\d+(?:\.\d+)*")

VersionNumber = tuple[int, ...]


def parse_version(version_text: str) -> VersionNumber | None:
    version_match = VERSION_PATTERN.search(version_text)
    if version_match is None:
        return None
    return tuple(int(part) for part in version_match.group().split("."))


def is_older_than(found_version: VersionNumber, minimum_version: VersionNumber) -> bool:
    compared_length = max(len(found_version), len(minimum_version))
    padded_found = found_version + (0,) * (compared_length - len(found_version))
    padded_minimum = minimum_version + (0,) * (compared_length - len(minimum_version))
    return padded_found < padded_minimum
