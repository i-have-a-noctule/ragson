import os
from pathlib import Path
from typing import override

from ragson_sdk.knowledge.base import KnowledgeBaseLoader
from ragson_sdk.knowledge.schemas import (
    ConceptDoc,
    KnowledgeBaseLoaderName,
    KnowledgeBaseSource,
    KnowledgeBundle,
)
from ragson_server.application.knowledge_bases.vocabulary import KnowledgeBaseVocabularies

LATER_MODIFICATION = 10.0


def concept(path: str, tags: tuple[str, ...]) -> ConceptDoc:
    return ConceptDoc(
        path=path, concept_type="policy", title=path, tags=tags, body="", content_hash=path
    )


class CountingLoader(KnowledgeBaseLoader):
    name = KnowledgeBaseLoaderName.OKF

    def __init__(self) -> None:
        super().__init__()
        self.tags: tuple[str, ...] = ("billing",)
        self.loads: list[str] = []

    @override
    def _load(self, source: KnowledgeBaseSource) -> KnowledgeBundle:
        self.loads.append(source.knowledge_base_id)
        return KnowledgeBundle(
            knowledge_base_id=source.knowledge_base_id,
            concepts=(concept("policies/refund.md", self.tags),),
            links=(),
        )


async def test_the_vocabulary_is_read_again_only_after_a_file_changes(tmp_path: Path):
    document = tmp_path / "docs" / "policies" / "refund.md"
    document.parent.mkdir(parents=True)
    document.write_text("refunds")
    loader = CountingLoader()
    vocabularies = KnowledgeBaseVocabularies(loader=loader, knowledge_bases_directory=tmp_path)

    first = await vocabularies.vocabulary(["docs"])
    await vocabularies.vocabulary(["docs"])
    loader.tags = ("hr",)
    later = document.stat().st_mtime + LATER_MODIFICATION
    os.utime(document, (later, later))
    after_change = await vocabularies.vocabulary(["docs"])

    assert first.tags == ("billing",)
    assert first.root_folders == ("policies",)
    assert after_change.tags == ("hr",)
    assert loader.loads == ["docs", "docs"]
    assert (await vocabularies.vocabulary(["missing"])).tags == ()
