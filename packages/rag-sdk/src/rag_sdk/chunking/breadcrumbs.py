from rag_sdk.authoring.bundle_assembly import UPLOAD_RESOURCE_SCHEME
from rag_sdk.chunking.text_splitting import HEADING_PATH_SEPARATOR
from rag_sdk.knowledge.schemas import ConceptDoc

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


def breadcrumb_of(concept: ConceptDoc, heading_path: str | None) -> str:
    origin = _upload_file_name(concept) or concept.path
    headings = heading_path.split(HEADING_PATH_SEPARATOR) if heading_path else []
    trail = [origin, concept.title, *(heading for heading in headings if heading != concept.title)]
    return BREADCRUMB_SEPARATOR.join(part for part in trail if part)


def upload_file_name_of(breadcrumb: str) -> str:
    return breadcrumb.split(BREADCRUMB_SEPARATOR, 1)[0]
