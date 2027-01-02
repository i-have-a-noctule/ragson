from collections.abc import AsyncIterator
from pathlib import Path, PurePosixPath

from ragson_sdk.conversion.converters.vision import IMAGE_MEDIA_TYPES
from ragson_sdk.conversion.errors import UnreadablePdfError
from ragson_sdk.conversion.page_counting import PdfPages
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.knowledge.errors import MissingAssetError
from ragson_sdk.knowledge.schemas import KnowledgeBundle
from ragson_sdk.language_models.schemas import ImagePart
from ragson_server.agents.testset_generation.schemas import ImageSource
from ragson_server.application.knowledge_base_drafts.bundle_files import bundle_file
from ragson_server.logging_config import get_logger

PDF_SUFFIX = ".pdf"
UNREADABLE_FILE_ERRORS = (MissingAssetError, UnreadablePdfError, OSError)

logger = get_logger(__name__)


class KnowledgeBaseImages:
    """The images in the original files of one knowledge base: image files and pages of PDFs."""

    def __init__(
        self, *, bundle: KnowledgeBundle, knowledge_base_root: Path, pdf_pages: PdfPages
    ) -> None:
        self._bundle = bundle
        self._root = knowledge_base_root
        self._pdf_pages = pdf_pages

    async def sources(self) -> AsyncIterator[ImageSource]:
        """Every readable image, in path order."""
        for concept in sorted(self._bundle.concepts, key=lambda concept: concept.path):
            if concept.asset_path is None:
                continue
            suffix = PurePosixPath(concept.asset_path).suffix.lower()
            if suffix in IMAGE_MEDIA_TYPES:
                yield ImageSource(concept_path=concept.path, asset_path=concept.asset_path)
            elif suffix == PDF_SUFFIX:
                for source in await self._pdf_sources(concept.path, concept.asset_path):
                    yield source

    async def count_up_to(self, maximum: int) -> int:
        """Stops at the maximum, so a large knowledge base does not open every PDF."""
        count = 0
        async for _ in self.sources():
            count += 1
            if count >= maximum:
                break
        return count

    async def read(self, source: ImageSource) -> ImagePart | None:
        """The image file as it is, or the PDF page drawn as PNG; None when it is unreadable."""
        try:
            content = await self._content_of(source.asset_path)
            if source.page_number is not None:
                page_png = await self._pdf_pages.png_image(content, source.page_number - 1)
                return ImagePart(media_type="image/png", data=page_png)
        except UNREADABLE_FILE_ERRORS as error:
            self._log_unreadable(source.asset_path, error)
            return None
        suffix = PurePosixPath(source.asset_path).suffix.lower()
        return ImagePart(media_type=IMAGE_MEDIA_TYPES[suffix], data=content)

    async def _pdf_sources(self, concept_path: str, asset_path: str) -> tuple[ImageSource, ...]:
        try:
            pages = await self._pdf_pages.picture_pages(await self._content_of(asset_path))
        except UNREADABLE_FILE_ERRORS as error:
            self._log_unreadable(asset_path, error)
            return ()
        return tuple(
            ImageSource(
                concept_path=concept_path,
                asset_path=asset_path,
                page_number=page.page_index + 1,
            )
            for page in pages
        )

    async def _content_of(self, asset_path: str) -> bytes:
        return await run_blocking(
            BlockingPool.FILES_AND_CPU, _original_bytes, self._root, asset_path
        )

    def _log_unreadable(self, asset_path: str, error: Exception) -> None:
        logger.warning(
            "testset_image_unreadable",
            knowledge_base_id=self._bundle.knowledge_base_id,
            asset_path=asset_path,
            error=str(error),
        )


def _original_bytes(knowledge_base_root: Path, asset_path: str) -> bytes:
    # The loader already matched the original with its concept, so only its place needs a check.
    asset_file = bundle_file(knowledge_base_root, asset_path)
    if asset_file is None:
        raise MissingAssetError(asset_path=asset_path)
    return asset_file.read_bytes()
