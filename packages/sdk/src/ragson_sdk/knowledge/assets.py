import posixpath
from hashlib import sha256
from pathlib import Path

from ragson_sdk.knowledge.file_walk import is_file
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
    is_missing = bundle_root is not None and not is_file(f"{bundle_root}/{asset_path}")
    return None if is_missing else asset_path


def parse_variant_path(parse_root: Path, sha256_digest: str) -> Path:
    return parse_root / f"{sha256_digest}{METADATA_SUFFIX}"


def read_parse(
    bundle_root: Path | None, asset_path: str, *, parse_root: Path | None = None
) -> bytes:
    if bundle_root is None:
        return b""
    if parse_root is not None:
        digest = sha256((bundle_root / asset_path).read_bytes()).hexdigest()
        variant = parse_variant_path(parse_root, digest)
        # An empty variant means that the parser found no text. No variant means that it does not
        # read this format, so the parse of the knowledge base is used.
        if variant.is_file():
            return variant.read_bytes()
    parse_file = bundle_root / parse_path_of(asset_path)
    return parse_file.read_bytes() if parse_file.is_file() else b""
