import re
from collections.abc import Mapping, Sequence
from typing import override

from ragson_sdk.authoring.asset_paths import asset_paths
from ragson_sdk.authoring.base import BundleComposer
from ragson_sdk.authoring.bundle_log import FILE_NOUN, bundle_log, count_phrase
from ragson_sdk.authoring.concept_typing import concept_type_of_file
from ragson_sdk.authoring.descriptions import describe_file, plain_text, title_of_file
from ragson_sdk.authoring.errors import AgentPlanError, CompositionTooLargeError
from ragson_sdk.authoring.planning import ConceptPlanner
from ragson_sdk.authoring.schemas import (
    COMPOSITION_STEP_CATALOGUING,
    COMPOSITION_STEP_PLANNING_FOLDERS,
    AgentFileProposal,
    AgentFolderProposal,
    AgenticComposerConfig,
    AssetBundle,
    AssetEntry,
    AssetFolder,
    BundleComposerName,
    BundleLayout,
    CompositionRequest,
    CompositionResult,
    ConceptType,
    DuplicatePair,
    FileCatalogueRequest,
    FileForComposition,
    FileForPrompt,
    FileReference,
    FolderForPrompt,
    FolderPlanRequest,
)
from ragson_sdk.authoring.slugs import unique_slugs
from ragson_sdk.conversion.markdown_blocks import blocks_from_markdown
from ragson_sdk.core.batching import batched
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.progress import ProgressListener, ProgressUpdate
from ragson_sdk.core.schemas import ModelUsage, summed_usage
from ragson_sdk.tracing.base import TracingRuntime

LAYOUT: BundleLayout = "agent_folders"
FILE_ID_PREFIX = "d"
FALLBACK_FOLDER_ID = "other"
FALLBACK_FOLDER_TITLE = "Other"
FALLBACK_FOLDER_INTRO = "Files the agent did not place in a topic folder."
MAX_TITLE_CHARACTERS = 120
MAX_TAG_CHARACTERS = 40
MAX_DESCRIPTION_CHARACTERS = 300
MAX_SUMMARY_CHARACTERS = 1200
CONCEPT_TYPE_VALUES = frozenset(concept_type.value for concept_type in ConceptType)
WHITESPACE = re.compile(r"\s+")
FOLDER_PLAN_STEP = "plan the folders"
SINGLE_STEP_TOTAL = 1


def _clean(text: str, max_characters: int) -> str:
    return WHITESPACE.sub(" ", text).strip()[:max_characters].strip()


def _file_for_prompt(
    file_id: str, file: FileForComposition, excerpt_characters: int
) -> FileForPrompt:
    # The excerpt is cut before the prompt: a whole parse can exceed the context window.
    excerpt = plain_text(file.text)[:excerpt_characters] if file.has_text else ""
    return FileForPrompt(
        file_id=file_id, file_name=file.file_name, title=title_of_file(file), excerpt=excerpt
    )


def _files_for_prompt(
    identified_files: Sequence[tuple[str, FileForComposition]], excerpt_characters: int
) -> tuple[FileForPrompt, ...]:
    return tuple(
        _file_for_prompt(file_id, file, excerpt_characters) for file_id, file in identified_files
    )


def _unique_folders(
    proposals: Sequence[AgentFolderProposal], max_folders: int
) -> list[AgentFolderProposal]:
    folders: dict[str, AgentFolderProposal] = {}
    for proposal in proposals:
        title = _clean(proposal.title, MAX_TITLE_CHARACTERS)
        is_usable = title and proposal.id not in folders and proposal.id != FALLBACK_FOLDER_ID
        if is_usable:
            folders[proposal.id] = proposal.model_copy(
                update={
                    "title": title,
                    "description": _clean(proposal.description, MAX_DESCRIPTION_CHARACTERS),
                    "intro": _clean(proposal.intro, MAX_DESCRIPTION_CHARACTERS),
                }
            )
    return list(folders.values())[:max_folders]


def _concept_type(
    proposal: AgentFileProposal | None, file: FileForComposition, title: str
) -> ConceptType:
    if proposal is not None and proposal.concept_type in CONCEPT_TYPE_VALUES:
        return ConceptType(proposal.concept_type)
    return concept_type_of_file(file, title, blocks_from_markdown(file.text))


def _duplicates(
    proposals: Mapping[str, AgentFileProposal], path_of_id: Mapping[str, str]
) -> tuple[DuplicatePair, ...]:
    reported: set[frozenset[str]] = set()
    pairs: list[DuplicatePair] = []
    for file_id, proposal in sorted(proposals.items()):
        kept_id = proposal.duplicate_of
        is_known_other_file = kept_id in path_of_id and kept_id != file_id
        if kept_id is None or not is_known_other_file:
            continue
        pair_key = frozenset({file_id, kept_id})
        if pair_key in reported:
            continue
        reported.add(pair_key)
        pairs.append(DuplicatePair(kept=path_of_id[kept_id], duplicate=path_of_id[file_id]))
    return tuple(pairs)


class AgenticComposer(BundleComposer):
    name = BundleComposerName.AGENTIC

    def __init__(
        self,
        *,
        planner: ConceptPlanner,
        config: AgenticComposerConfig | None = None,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._planner = planner
        self._config = config or AgenticComposerConfig()

    @override
    async def _compose(
        self, request: CompositionRequest, progress: ProgressListener
    ) -> CompositionResult:
        files = request.files
        if len(files) > self._config.max_files:
            raise CompositionTooLargeError(files=len(files), limit=self._config.max_files)
        file_ids = [f"{FILE_ID_PREFIX}{position}" for position in range(1, len(files) + 1)]
        progress(
            ProgressUpdate(step=COMPOSITION_STEP_PLANNING_FOLDERS, done=0, total=SINGLE_STEP_TOTAL)
        )
        folders, folder_usage = await self._plan_folders(request, files, file_ids)
        proposals, catalogue_usage = await self._catalogue_files(files, file_ids, folders, progress)
        return await run_blocking(
            BlockingPool.FILES_AND_CPU,
            self._composition,
            request,
            file_ids,
            folders,
            proposals,
            folder_usage.plus(catalogue_usage),
        )

    def _composition(
        self,
        request: CompositionRequest,
        file_ids: Sequence[str],
        folders: Sequence[AgentFolderProposal],
        proposals: Mapping[str, AgentFileProposal],
        usage: ModelUsage,
    ) -> CompositionResult:
        files = request.files
        folder_id_of_file = {
            file_id: self._folder_id(proposals.get(file_id), folders) for file_id in file_ids
        }
        asset_folders, directory_of_folder = self._asset_folders(
            folders, set(folder_id_of_file.values())
        )
        paths = asset_paths(
            {
                file.file_name: directory_of_folder[folder_id_of_file[file_id]]
                for file_id, file in zip(file_ids, files, strict=True)
            }
        )
        path_of_id = {
            file_id: paths[file.file_name] for file_id, file in zip(file_ids, files, strict=True)
        }
        assets = tuple(
            self._entry(file, proposals.get(file_id), path_of_id, file_id)
            for file_id, file in zip(file_ids, files, strict=True)
        )
        bundle = AssetBundle(
            knowledge_base_id=request.knowledge_base_id,
            title=request.title,
            description=(
                f"Knowledge base organised by an agent from {count_phrase(len(files), FILE_NOUN)}."
            ),
            assets=tuple(sorted(assets, key=lambda entry: entry.path)),
            folders=asset_folders,
            log=bundle_log(request, composer=self.name, layout=LAYOUT),
        )
        return CompositionResult(
            bundle=bundle,
            composer=self.name,
            layout=LAYOUT,
            folders=len(asset_folders),
            duplicates=_duplicates(proposals, path_of_id),
            usage=usage,
        )

    async def _plan_folders(
        self,
        request: CompositionRequest,
        files: Sequence[FileForComposition],
        file_ids: Sequence[str],
    ) -> tuple[list[AgentFolderProposal], ModelUsage]:
        plan = await self._planner.plan_folders(
            FolderPlanRequest(
                knowledge_base_title=request.title,
                max_folders=self._config.max_folders,
                files=await run_blocking(
                    BlockingPool.FILES_AND_CPU,
                    _files_for_prompt,
                    list(zip(file_ids, files, strict=True)),
                    self._config.planning_excerpt_characters,
                ),
            )
        )
        folders = _unique_folders(plan.folders, self._config.max_folders)
        if not folders:
            raise AgentPlanError(step=FOLDER_PLAN_STEP, reason="it proposed no usable folder")
        return folders, plan.usage

    async def _catalogue_files(
        self,
        files: Sequence[FileForComposition],
        file_ids: Sequence[str],
        folders: Sequence[AgentFolderProposal],
        progress: ProgressListener,
    ) -> tuple[dict[str, AgentFileProposal], ModelUsage]:
        folder_references = tuple(
            FolderForPrompt(folder_id=folder.id, title=folder.title, description=folder.description)
            for folder in folders
        )
        catalogue = tuple(
            FileReference(file_id=file_id, title=title_of_file(file))
            for file_id, file in zip(file_ids, files, strict=True)
        )
        proposals: dict[str, AgentFileProposal] = {}
        usages: list[ModelUsage] = []
        batches = list(batched(tuple(range(len(files))), self._config.files_per_batch))
        for position, batch in enumerate(batches, start=1):
            batch_ids = {file_ids[index] for index in batch}
            batch_catalogue = await self._planner.catalogue(
                FileCatalogueRequest(
                    folders=folder_references,
                    catalogue=catalogue,
                    files=await run_blocking(
                        BlockingPool.FILES_AND_CPU,
                        _files_for_prompt,
                        [(file_ids[index], files[index]) for index in batch],
                        self._config.batch_excerpt_characters,
                    ),
                    tags_per_file=self._config.tags_per_file,
                    related_links_per_file=self._config.related_links_per_file,
                )
            )
            usages.append(batch_catalogue.usage)
            for proposal in batch_catalogue.files:
                if proposal.id in batch_ids and proposal.id not in proposals:
                    proposals[proposal.id] = proposal
            progress(
                ProgressUpdate(step=COMPOSITION_STEP_CATALOGUING, done=position, total=len(batches))
            )
        return proposals, summed_usage(usages)

    def _folder_id(
        self, proposal: AgentFileProposal | None, folders: Sequence[AgentFolderProposal]
    ) -> str:
        planned_ids = {folder.id for folder in folders}
        if proposal is not None and proposal.folder in planned_ids:
            return proposal.folder
        return FALLBACK_FOLDER_ID

    def _asset_folders(
        self, folders: Sequence[AgentFolderProposal], used_ids: set[str]
    ) -> tuple[tuple[AssetFolder, ...], dict[str, str]]:
        has_unplaced_files = FALLBACK_FOLDER_ID in used_ids
        planned = [
            (folder.id, folder.title, folder.intro or folder.description)
            for folder in folders
            if folder.id in used_ids
        ]
        planned.append((FALLBACK_FOLDER_ID, FALLBACK_FOLDER_TITLE, FALLBACK_FOLDER_INTRO))
        slugs = unique_slugs([title for _, title, _ in planned])
        directory_of_folder = {
            folder_id: slug for (folder_id, _, _), slug in zip(planned, slugs, strict=True)
        }
        asset_folders = tuple(
            AssetFolder(directory=directory_of_folder[folder_id], title=title, intro=intro)
            for folder_id, title, intro in planned
            if folder_id != FALLBACK_FOLDER_ID or has_unplaced_files
        )
        return asset_folders, directory_of_folder

    def _entry(
        self,
        file: FileForComposition,
        proposal: AgentFileProposal | None,
        path_of_id: Mapping[str, str],
        file_id: str,
    ) -> AssetEntry:
        proposed_title = _clean(proposal.title, MAX_TITLE_CHARACTERS) if proposal else ""
        title = proposed_title or title_of_file(file)
        description = _clean(proposal.description, MAX_DESCRIPTION_CHARACTERS) if proposal else ""
        proposed_tags = proposal.tags if proposal else ()
        tags = dict.fromkeys(_clean(tag, MAX_TAG_CHARACTERS).lower() for tag in proposed_tags)
        summary = _clean(proposal.summary, MAX_SUMMARY_CHARACTERS) if proposal else ""
        related = dict.fromkeys(
            path_of_id[related_id]
            for related_id in (proposal.related if proposal else ())
            if related_id in path_of_id and related_id != file_id
        )
        return AssetEntry(
            path=path_of_id[file_id],
            source_file_name=file.file_name,
            concept_type=_concept_type(proposal, file, title),
            title=title,
            description=description or describe_file(file, blocks_from_markdown(file.text)),
            tags=tuple(tag for tag in tags if tag)[: self._config.tags_per_file],
            summary=summary if summary and file.has_text else None,
            related=tuple(related)[: self._config.related_links_per_file],
            parsed=file.has_text,
        )
