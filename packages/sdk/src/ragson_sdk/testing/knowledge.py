import posixpath
from pathlib import Path

from ragson_sdk.knowledge.assets import metadata_path_of, parse_path_of

TEXT_ENCODING = "utf-8"


def write_asset(
    bundle_root: Path,
    asset_path: str,
    *,
    parse: str | None,
    original: bytes = b"original bytes",
    concept_type: str = "reference",
) -> None:
    """One original with its metadata file and, when given, its parse in `.parsed/`."""
    file_name = posixpath.basename(asset_path)
    files = {
        asset_path: original,
        metadata_path_of(asset_path): (
            f'---\ntype: {concept_type}\ntitle: "{file_name}"\nresource: "{file_name}"\n---\n'
        ).encode(TEXT_ENCODING),
    }
    if parse is not None:
        files[parse_path_of(asset_path)] = parse.encode(TEXT_ENCODING)
    for relative_path, content in files.items():
        destination = bundle_root / relative_path
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_bytes(content)
