"""The files of a knowledge base that Ragson keeps in memory between two questions.

Catches:
- a knowledge base in use that leaves the memory, so each question reads every file again
- an idle knowledge base that stays in memory for ever
- a question after the release that finds no document
"""

from pathlib import Path

from ragson_sdk.knowledge.concept_lookup import ConceptLookup
from ragson_sdk.knowledge.okf_loader import OKFKnowledgeBaseLoader

ONE_HOUR = 3600.0


async def test_an_idle_knowledge_base_leaves_the_memory_and_the_next_question_reads_it_again(
    tmp_path: Path,
):
    (tmp_path / "shop").mkdir()
    (tmp_path / "shop" / "refunds.md").write_text(
        "---\ntype: note\ntitle: Refunds\n---\nFive days.\n", encoding="utf-8"
    )
    lookup = ConceptLookup(loader=OKFKnowledgeBaseLoader(), knowledge_bases_directory=tmp_path)
    await lookup.concepts_of(["shop"])

    released_in_use = lookup.release_if_idle(ONE_HOUR)
    released_when_idle = lookup.release_if_idle(0.0)
    released_again = lookup.release_if_idle(0.0)

    [found] = await lookup.concepts_of(["shop"])
    assert (released_in_use, released_when_idle, released_again) == (False, True, False)
    assert (found.concept.path, found.concept.title) == ("refunds.md", "Refunds")
