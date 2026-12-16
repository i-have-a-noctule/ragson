from dataclasses import dataclass

from pydantic_ai import ModelRetry, RunContext

from ragson_sdk.knowledge.schemas import KnowledgeBundle
from ragson_server.agents.testset_generation.concept_trust import folder_of
from ragson_server.agents.testset_generation.schemas import (
    ConceptSummary,
    PlannerToolListener,
)

MAXIMUM_LISTED_CONCEPTS = 60


@dataclass(frozen=True)
class PlanningDeps:
    bundle: KnowledgeBundle
    concept_characters: int
    on_tool_call: PlannerToolListener


def list_concepts(
    context: RunContext[PlanningDeps],
    folder: str | None = None,
    concept_type: str | None = None,
) -> list[ConceptSummary]:
    """List up to 60 concepts, optionally only one folder or one concept type.

    Args:
        folder: the first path segment of the concepts to list, for example "policies".
        concept_type: only concepts of this type, for example "guide".
    """
    context.deps.on_tool_call("list_concepts", folder)
    matching = [
        concept
        for concept in context.deps.bundle.concepts
        if (folder is None or folder_of(concept.path) == folder)
        and (concept_type is None or concept.concept_type == concept_type)
    ]
    return [
        ConceptSummary(
            path=concept.path,
            title=concept.title,
            concept_type=concept.concept_type,
            status=concept.status,
            trust_tier=concept.trust_tier,
            tags=concept.tags,
        )
        for concept in matching[:MAXIMUM_LISTED_CONCEPTS]
    ]


def read_concept(context: RunContext[PlanningDeps], path: str) -> str:
    """Read the title and the beginning of one concept's text.

    Args:
        path: the concept path, as list_concepts returns it.
    """
    context.deps.on_tool_call("read_concept", path)
    concept = next(
        (concept for concept in context.deps.bundle.concepts if concept.path == path), None
    )
    if concept is None:
        raise ModelRetry(f"unknown path {path}; call list_concepts to see the paths")
    return f"{concept.title}\n\n{concept.body[: context.deps.concept_characters]}"


def linked_concepts(context: RunContext[PlanningDeps], path: str) -> list[str]:
    """List the paths of the concepts that one concept links to.

    Args:
        path: the concept path, as list_concepts returns it.
    """
    context.deps.on_tool_call("linked_concepts", path)
    return [link.target for link in context.deps.bundle.links if link.source == path]


PLANNING_TOOLS = (list_concepts, read_concept, linked_concepts)
