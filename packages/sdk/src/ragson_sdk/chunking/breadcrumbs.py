import posixpath

from ragson_sdk.chunking.text_splitting import HEADING_PATH_SEPARATOR
from ragson_sdk.knowledge.schemas import UPLOAD_RESOURCE_SCHEME, ConceptDoc

BREADCRUMB_SEPARATOR = " \u203a "
BREADCRUMB_TEXT_SEPARATOR = "\n\n"
RESOURCE_PATH_SEPARATOR = "/"


def _upload_file_name(concept: ConceptDoc) -> str | None:
    return next(
        (
            source.resource.rsplit(RESOURCE_PATH_SEPARATOR, 1)[-1]
            for source in concept.sources
            if source.resource.startswith(UPLOAD_RESOURCE_SCHEME)
        ),
        None,
    )


def _origin_of(concept: ConceptDoc) -> str:
    if concept.asset_path is not None:
        return posixpath.basename(concept.asset_path)
    return _upload_file_name(concept) or concept.path


def breadcrumb_of(concept: ConceptDoc, heading_path: str | None) -> str:
    origin = _origin_of(concept)
    headings = heading_path.split(HEADING_PATH_SEPARATOR) if heading_path else []
    trail = [origin, concept.title, *(heading for heading in headings if heading != concept.title)]
    return BREADCRUMB_SEPARATOR.join(part for part in trail if part)
