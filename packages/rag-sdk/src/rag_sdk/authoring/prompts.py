from collections.abc import Sequence

from typing_extensions import override

from rag_sdk.authoring.schemas import (
    ConceptPlanPromptRequest,
    FolderPlanPromptRequest,
    UnitForPrompt,
)
from rag_sdk.core.schemas import FrozenModel
from rag_sdk.prompts.base import Prompt
from rag_sdk.prompts.schemas import PromptName

SECTION_SEPARATOR = "\n\n"
HEADING_PATH_SEPARATOR = " > "

FOLDER_PLAN_INSTRUCTION = """You organise sections of uploaded documents into a knowledge base \
stored as an Open Knowledge Format (OKF) bundle: a folder tree of Markdown concepts.
Propose between 1 and {max_folders} topic folders a reader would browse to find these sections.
Name folders by topic, never by source file. Every section must fit one of your folders.
Respond ONLY with a JSON array:
[{{"id": "f1", "title": "<folder title, 1 to 5 words>", "description": "<one sentence>"}}]
No prose."""

CONCEPT_PLAN_INSTRUCTION = """You are writing the catalogue of an Open Knowledge Format (OKF) \
knowledge base. Each section in the batch becomes one concept.
For every section in the batch, return:
- "folder": the id of the folder it belongs in
- "title": a short, specific concept title, unique across the catalogue
- "description": one sentence saying what the section covers
- "tags": up to {tags_per_concept} lowercase keywords
- "type": "guide" for steps to follow, "reference" for tables or lookup data, else "concept"
- "related": up to {related_links_per_concept} ids of other catalogue sections a reader \
should see next
- "duplicate_of": the id of another catalogue section that says the same thing, else null
Use only folder and section ids listed below.
Respond ONLY with a JSON array, one entry per batch section:
[{{"id": "u3", "folder": "f1", "title": "...", "description": "...", "tags": ["..."], \
"type": "concept", "related": ["u7"], "duplicate_of": null}}]
No prose."""


def _rendered_unit(unit: UnitForPrompt) -> str:
    origin = HEADING_PATH_SEPARATOR.join((unit.document_title, *unit.heading_path[1:]))
    heading = f"[section {unit.unit_id}] {unit.title} (from {origin})"
    return f"{heading}\n{unit.excerpt}" if unit.excerpt else heading


def _rendered_units(units: Sequence[UnitForPrompt]) -> str:
    return SECTION_SEPARATOR.join(_rendered_unit(unit) for unit in units)


class FolderPlanPrompt(Prompt):
    name = PromptName.AUTHORING_FOLDER_PLAN

    @override
    def _render(self, request: FrozenModel) -> str:
        prompt_request = FolderPlanPromptRequest.model_validate(request)
        instruction = FOLDER_PLAN_INSTRUCTION.format(max_folders=prompt_request.max_folders)
        return (
            f"{instruction}\n\nKnowledge base: {prompt_request.knowledge_base_title}\n\n"
            f"Sections:\n{_rendered_units(prompt_request.units)}"
        )


class ConceptPlanPrompt(Prompt):
    name = PromptName.AUTHORING_CONCEPT_PLAN

    @override
    def _render(self, request: FrozenModel) -> str:
        prompt_request = ConceptPlanPromptRequest.model_validate(request)
        instruction = CONCEPT_PLAN_INSTRUCTION.format(
            tags_per_concept=prompt_request.tags_per_concept,
            related_links_per_concept=prompt_request.related_links_per_concept,
        )
        folders = "\n".join(
            f"[folder {folder.folder_id}] {folder.title}: {folder.description}"
            for folder in prompt_request.folders
        )
        catalogue = "\n".join(
            f"[catalogue {reference.unit_id}] {reference.title}"
            for reference in prompt_request.catalogue
        )
        return (
            f"{instruction}\n\nFolders:\n{folders}\n\nCatalogue:\n{catalogue}\n\n"
            f"Batch:\n{_rendered_units(prompt_request.units)}"
        )
