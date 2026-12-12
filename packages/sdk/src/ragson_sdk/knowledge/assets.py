import posixpath
from pathlib import Path

from ragson_sdk.knowledge.schemas import METADATA_SUFFIX, PARSE_CACHE_DIRECTORY

URL_SCHEME_SEPARATOR = "://"
PARENT_DIRECTORY = ".."


def metadata_path_of(asset_path: str) -> str:
    return f"{asset_path}{METADATA_SUFFIX}"


def parse_path_of(asset_path: str) -> str:
    return f"{PARSE_CACHE_DIRECTORY}/{asset_path}{METADATA_SUFFIX}"


def asset_path_of(concept_path: str, resource: str | None, bundle_root: Path | None) -> str | None:
    """Resolve the `resource` of a metadata file (OKF 0.3: relative to its folder).

    Return None when the resource is not a file of the bundle: no resource, a URL,
    a path outside the bundle, or a file missing from `bundle_root`.
    """
    if not resource or URL_SCHEME_SEPARATOR in resource:
        return None
    asset_path = posixpath.normpath(posixpath.join(posixpath.dirname(concept_path), resource))
    is_outside_bundle = asset_path.startswith(PARENT_DIRECTORY) or posixpath.isabs(asset_path)
    if is_outside_bundle:
        return None
    is_missing = bundle_root is not None and not (bundle_root / asset_path).is_file()
    return None if is_missing else asset_path


def read_parse(bundle_root: Path | None, asset_path: str) -> bytes:
    if bundle_root is None:
        return b""
    parse_file = bundle_root / parse_path_of(asset_path)
    return parse_file.read_bytes() if parse_file.is_file() else b""
