import re
from collections.abc import Sequence
from typing import TypeVar

from pydantic import BaseModel, ValidationError
from typing_extensions import override

from rag_sdk.authoring.base import BundleComposer
from rag_sdk.authoring.block_rendering import render_blocks
from rag_sdk.authoring.bundle_assembly import (
    bundle_indexes,
    bundle_log,
    citations,
    concept_body,
    concept_paths,
)
from rag_sdk.authoring.concept_typing import concept_type_of
from rag_sdk.authoring.descriptions import describe_unit, plain_text
from rag_sdk.authoring.errors import (
    AgentPlanError,
    CompositionTooLargeError,
    NoConvertibleDocumentsError,
)
from rag_sdk.authoring.folder_layouts import ROOT_FOLDER_PATH, folder_count
from rag_sdk.authoring.prompts import ConceptPlanPrompt, FolderPlanPrompt
from rag_sdk.authoring.schemas import (
    AgentConceptProposal,
    AgentFolderProposal,
    AgenticComposerConfig,
    BundleComposerName,
    BundleLayout,
    ComposedBundle,
    ComposedConcept,
    CompositionRequest,
    CompositionResult,
    ConceptPlanPromptRequest,
    ConceptType,
    FolderForPrompt,
    FolderPlanPromptRequest,
    KnowledgeUnit,
    SourceCitation,
    TopicFolder,
    UnitForPrompt,
    UnitReference,
)
from rag_sdk.authoring.segmentation import qualify_titles, segment_document
from rag_sdk.authoring.slugs import unique_slugs
from rag_sdk.conversion.schemas import ConversionStatus
from rag_sdk.core.batching import batched
from rag_sdk.core.schemas import ModelUsage, summed_usage
from rag_sdk.language_models.base import LanguageModel
from rag_sdk.language_models.errors import JsonOutputParseError
from rag_sdk.language_models.json_output import parse_json_array
from rag_sdk.language_models.schemas import ChatMessage, CompletionRequest
from rag_sdk.prompts.base import Prompt
from rag_sdk.tracing.base import TracingRuntime

LAYOUT: BundleLayout = "agent_folders"
UNIT_ID_PREFIX = "u"
FALLBACK_FOLDER_ID = "other"
FALLBACK_FOLDER_TITLE = "Other"
FALLBACK_FOLDER_DESCRIPTION = "Sections the agent did not place in a topic folder."
PARSE_ATTEMPTS = 2
MAX_TITLE_CHARACTERS = 120
MAX_TAG_CHARACTERS = 40
MAX_DESCRIPTION_CHARACTERS = 300
CONCEPT_TYPE_VALUES = frozenset(concept_type.value for concept_type in ConceptType)
WHITESPACE = re.compile(r"\s+")
FOLDER_PLAN_STEP = "plan the folders"
CONCEPT_PLAN_STEP = "catalogue the sections"

ProposalModel = TypeVar("ProposalModel", bound=BaseModel)


def _clean(text: str, max_characters: int) -> str:
    return WHITESPACE.sub(" ", text).strip()[:max_characters].strip()


def _excerpt(unit: KnowledgeUnit, max_characters: int) -> str:
    return plain_text(render_blocks(unit.blocks))[:max_characters]


def _unit_for_prompt(unit_id: str, unit: KnowledgeUnit, excerpt_characters: int) -> UnitForPrompt:
    return UnitForPrompt(
        unit_id=unit_id,
        title=unit.title,
        document_title=unit.document_title,
        heading_path=unit.heading_path,
        excerpt=_excerpt(unit, excerpt_characters),
    )


def _proposals(raw_text: str | None, model: type[ProposalModel]) -> list[ProposalModel]:
    proposals: list[ProposalModel] = []
    for entry in parse_json_array(raw_text):
        try:
            proposals.append(model.model_validate(entry))
        except ValidationError:
            continue
    return proposals


def _unique_folders(
    proposals: Sequence[AgentFolderProposal], max_folders: int
) -> list[AgentFolderProposal]:
    folders: dict[str, AgentFolderProposal] = {}
    for proposal in proposals:
        title = _clean(proposal.title, MAX_TITLE_CHARACTERS)
        if title and proposal.id not in folders and proposal.id != FALLBACK_FOLDER_ID:
            description = _clean(proposal.description, MAX_DESCRIPTION_CHARACTERS)
            folders[proposal.id] = proposal.model_copy(
                update={"title": title, "description": description}
            )
    return list(folders.values())[:max_folders]


def _concept_type(proposal: AgentConceptProposal | None, unit: KnowledgeUnit) -> ConceptType:
    if proposal is not None and proposal.concept_type in CONCEPT_TYPE_VALUES:
        return ConceptType(proposal.concept_type)
    return concept_type_of(unit)


class AgenticComposer(BundleComposer):
    name = BundleComposerName.AGENTIC

    def __init__(
        self,
        *,
        language_model: LanguageModel,
        config: AgenticComposerConfig | None = None,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._language_model = language_model
        self._config = config or AgenticComposerConfig()
        self._folder_prompt = FolderPlanPrompt()
        self._concept_prompt = ConceptPlanPrompt()

    @override
    def _compose(self, request: CompositionRequest) -> CompositionResult:
        converted = [
            conversion
            for conversion in request.documents
            if conversion.status is ConversionStatus.CONVERTED
        ]
        units = qualify_titles(
            [
                unit
                for conversion in converted
                for unit in segment_document(conversion, self._config.segmentation)
            ]
        )
        if not units:
            raise NoConvertibleDocumentsError(knowledge_base_id=request.knowledge_base_id)
        if len(units) > self._config.max_units:
            raise CompositionTooLargeError(units=len(units), limit=self._config.max_units)
        unit_ids = [f"{UNIT_ID_PREFIX}{position}" for position in range(1, len(units) + 1)]
        folders, folder_usage = self._plan_folders(request, units, unit_ids)
        proposals, concept_usage = self._plan_concepts(units, unit_ids, folders)
        index_of_id = {unit_id: index for index, unit_id in enumerate(unit_ids)}
        surviving, kept_index = self._resolve_duplicates(units, proposals, index_of_id)
        titles = self._titles(units, proposals)
        root_folder = self._root_folder(request, len(converted), folders, surviving, proposals)
        paths = concept_paths(root_folder, titles)
        citations_by_document = citations(request.knowledge_base_id, converted)
        sources_of = {index: [units[index].document.sha256] for index in surviving}
        for index, kept in kept_index.items():
            document = units[index].document.sha256
            if document not in sources_of[kept]:
                sources_of[kept].append(document)
        concepts = tuple(
            self._concept(
                index,
                units=units,
                titles=titles,
                paths=paths,
                proposal=proposals.get(index),
                sources=[citations_by_document[document] for document in sources_of[index]],
                related=self._related(index, proposals, index_of_id, kept_index, paths),
            )
            for index in sorted(paths, key=paths.__getitem__)
        )
        descriptions_by_path = {concept.path: concept.description for concept in concepts}
        bundle = ComposedBundle(
            knowledge_base_id=request.knowledge_base_id,
            title=request.title,
            concepts=concepts,
            indexes=bundle_indexes(
                root_folder, titles=titles, paths=paths, descriptions_by_path=descriptions_by_path
            ),
            log=bundle_log(
                request, composer=self.name, converted_documents=len(converted), layout=LAYOUT
            ),
        )
        return CompositionResult(
            bundle=bundle,
            composer=self.name,
            layout=LAYOUT,
            units=len(surviving),
            folders=folder_count(root_folder),
            merged_duplicates=len(units) - len(surviving),
            usage=folder_usage.plus(concept_usage),
        )

    def _ask(
        self,
        prompt: Prompt,
        prompt_request: FolderPlanPromptRequest | ConceptPlanPromptRequest,
        model: type[ProposalModel],
        step: str,
    ) -> tuple[list[ProposalModel], ModelUsage]:
        usages: list[ModelUsage] = []
        for _ in range(PARSE_ATTEMPTS):
            completion = self._language_model.complete(
                CompletionRequest(
                    messages=(ChatMessage.user(prompt.generate(prompt_request)),),
                    prompt_name=prompt.name,
                )
            )
            usages.append(completion.usage)
            try:
                return _proposals(completion.content, model), summed_usage(usages)
            except JsonOutputParseError:
                continue
        raise AgentPlanError(step=step, reason="the language model did not return a JSON array")

    def _plan_folders(
        self, request: CompositionRequest, units: Sequence[KnowledgeUnit], unit_ids: Sequence[str]
    ) -> tuple[list[AgentFolderProposal], ModelUsage]:
        prompt_request = FolderPlanPromptRequest(
            knowledge_base_title=request.title,
            max_folders=self._config.max_folders,
            units=tuple(
                _unit_for_prompt(unit_id, unit, self._config.planning_excerpt_characters)
                for unit_id, unit in zip(unit_ids, units, strict=True)
            ),
        )
        proposals, usage = self._ask(
            self._folder_prompt, prompt_request, AgentFolderProposal, FOLDER_PLAN_STEP
        )
        folders = _unique_folders(proposals, self._config.max_folders)
        if not folders:
            raise AgentPlanError(step=FOLDER_PLAN_STEP, reason="it proposed no usable folder")
        return folders, usage

    def _plan_concepts(
        self,
        units: Sequence[KnowledgeUnit],
        unit_ids: Sequence[str],
        folders: Sequence[AgentFolderProposal],
    ) -> tuple[dict[int, AgentConceptProposal], ModelUsage]:
        folder_references = tuple(
            FolderForPrompt(folder_id=folder.id, title=folder.title, description=folder.description)
            for folder in folders
        )
        catalogue = tuple(
            UnitReference(unit_id=unit_id, title=unit.title)
            for unit_id, unit in zip(unit_ids, units, strict=True)
        )
        index_of_id = {unit_id: index for index, unit_id in enumerate(unit_ids)}
        proposals: dict[int, AgentConceptProposal] = {}
        usages: list[ModelUsage] = []
        for batch in batched(tuple(range(len(units))), self._config.units_per_batch):
            prompt_request = ConceptPlanPromptRequest(
                folders=folder_references,
                catalogue=catalogue,
                units=tuple(
                    _unit_for_prompt(
                        unit_ids[index], units[index], self._config.batch_excerpt_characters
                    )
                    for index in batch
                ),
                tags_per_concept=self._config.tags_per_concept,
                related_links_per_concept=self._config.related_links_per_concept,
            )
            batch_proposals, usage = self._ask(
                self._concept_prompt, prompt_request, AgentConceptProposal, CONCEPT_PLAN_STEP
            )
            usages.append(usage)
            batch_indices = set(batch)
            for proposal in batch_proposals:
                index = index_of_id.get(proposal.id)
                if index in batch_indices and index not in proposals:
                    proposals[index] = proposal
        return proposals, summed_usage(usages)

    def _resolve_duplicates(
        self,
        units: Sequence[KnowledgeUnit],
        proposals: dict[int, AgentConceptProposal],
        index_of_id: dict[str, int],
    ) -> tuple[list[int], dict[int, int]]:
        kept_index: dict[int, int] = {}
        for index in range(len(units)):
            proposal = proposals.get(index)
            target = index_of_id.get(proposal.duplicate_of or "") if proposal else None
            if target is None or target == index:
                continue
            kept = kept_index.get(target, target)
            if kept != index:
                kept_index[index] = kept
        surviving = [index for index in range(len(units)) if index not in kept_index]
        return surviving, kept_index

    def _titles(
        self, units: Sequence[KnowledgeUnit], proposals: dict[int, AgentConceptProposal]
    ) -> list[str]:
        titles: list[str] = []
        for index, unit in enumerate(units):
            proposal = proposals.get(index)
            proposed_title = _clean(proposal.title, MAX_TITLE_CHARACTERS) if proposal else ""
            titles.append(proposed_title or unit.title)
        return titles

    def _root_folder(
        self,
        request: CompositionRequest,
        converted_documents: int,
        folders: Sequence[AgentFolderProposal],
        surviving: Sequence[int],
        proposals: dict[int, AgentConceptProposal],
    ) -> TopicFolder:
        folder_ids = {folder.id for folder in folders}
        members: dict[str, list[int]] = {folder.id: [] for folder in folders}
        members[FALLBACK_FOLDER_ID] = []
        for index in surviving:
            proposal = proposals.get(index)
            folder_id = proposal.folder if proposal and proposal.folder in folder_ids else None
            members[folder_id or FALLBACK_FOLDER_ID].append(index)
        planned = [
            (folder.title, folder.description, members[folder.id])
            for folder in folders
            if members[folder.id]
        ]
        if members[FALLBACK_FOLDER_ID]:
            planned.append(
                (FALLBACK_FOLDER_TITLE, FALLBACK_FOLDER_DESCRIPTION, members[FALLBACK_FOLDER_ID])
            )
        slugs = unique_slugs([title for title, _, _ in planned])
        return TopicFolder(
            path=ROOT_FOLDER_PATH,
            title=request.title,
            description=(
                f"Knowledge base organised by an agent from {converted_documents} documents."
            ),
            unit_indices=(),
            subfolders=tuple(
                TopicFolder(
                    path=slug,
                    title=title,
                    description=description or f"Concepts about {title}.",
                    unit_indices=tuple(unit_indices),
                )
                for slug, (title, description, unit_indices) in zip(slugs, planned, strict=True)
            ),
        )

    def _related(
        self,
        index: int,
        proposals: dict[int, AgentConceptProposal],
        index_of_id: dict[str, int],
        kept_index: dict[int, int],
        paths: dict[int, str],
    ) -> list[int]:
        proposal = proposals.get(index)
        related: list[int] = []
        for unit_id in proposal.related if proposal else ():
            target = index_of_id.get(unit_id)
            if target is None:
                continue
            target = kept_index.get(target, target)
            if target != index and target in paths and target not in related:
                related.append(target)
        return related[: self._config.related_links_per_concept]

    def _concept(
        self,
        index: int,
        *,
        units: Sequence[KnowledgeUnit],
        titles: Sequence[str],
        paths: dict[int, str],
        proposal: AgentConceptProposal | None,
        sources: Sequence[SourceCitation],
        related: Sequence[int],
    ) -> ComposedConcept:
        unit = units[index]
        description = _clean(proposal.description, MAX_DESCRIPTION_CHARACTERS) if proposal else ""
        proposed_tags = proposal.tags if proposal else ()
        tags = list(dict.fromkeys(_clean(tag, MAX_TAG_CHARACTERS).lower() for tag in proposed_tags))
        return ComposedConcept(
            path=paths[index],
            concept_type=_concept_type(proposal, unit),
            title=titles[index],
            description=description or describe_unit(unit),
            tags=tuple(tag for tag in tags if tag)[: self._config.tags_per_concept],
            sources=tuple(sources),
            body=concept_body(
                unit,
                title=titles[index],
                own_path=paths[index],
                sources=sources,
                related=[(titles[target], paths[target]) for target in related],
            ),
        )
