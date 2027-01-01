"""The filter values that Ragson offers to a model for one or several knowledge bases.

Catches:
- a value of one knowledge base that disappears when a question reads two of them
- a value that shows twice because two knowledge bases hold it
- a new file whose values never show, because the old values stay in memory
"""

from pathlib import Path

from ragson_sdk.chunks.schemas import KnowledgeBaseVocabulary
from ragson_sdk.knowledge.okf_loader import OKFKnowledgeBaseLoader
from ragson_server.application.knowledge_bases.vocabulary import KnowledgeBaseVocabularies


def write_note(path: Path, *, concept_type: str, tags: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        f"---\ntype: {concept_type}\ntitle: A note\ntags: [{tags}]\n---\nText.\n", encoding="utf-8"
    )


async def test_the_values_of_two_knowledge_bases_join_and_follow_a_new_file(tmp_path: Path):
    write_note(tmp_path / "shop" / "policies" / "refunds.md", concept_type="rule", tags="money")
    write_note(tmp_path / "bank" / "cards.md", concept_type="guide", tags="money, cards")
    vocabularies = KnowledgeBaseVocabularies(
        loader=OKFKnowledgeBaseLoader(), knowledge_bases_directory=tmp_path
    )

    joined = await vocabularies.vocabulary(["shop", "bank", "missing"])
    write_note(tmp_path / "bank" / "loans" / "rates.md", concept_type="table", tags="loans")
    after_the_new_file = await vocabularies.vocabulary(["bank"])

    assert joined == KnowledgeBaseVocabulary(
        concept_types=("guide", "rule"),
        tags=("cards", "money"),
        statuses=("stable",),
        trust_tiers=("unverified",),
        root_folders=("policies",),
    )
    assert after_the_new_file.concept_types == ("guide", "table")
    assert after_the_new_file.root_folders == ("loans",)
