from collections.abc import Sequence
from typing import override

from rag_sdk.authoring.schemas import FileCatalogueRequest, FileForPrompt, FolderPlanRequest
from rag_sdk.core.schemas import FrozenModel
from rag_sdk.prompts.base import Prompt
from rag_sdk.prompts.schemas import PromptName

SECTION_SEPARATOR = "\n\n"

FOLDER_PLAN_INSTRUCTION = """You organise uploaded files into the folders of an Open Knowledge \
Format (OKF) knowledge base. Each file stays unchanged: you only choose folders.
Propose between 1 and {max_folders} topic folders a reader would browse to find these files.
Name folders by topic, never by source file. Every file must fit one of your folders.
Give each folder a short id (f1, f2, ...), a title of 1 to 5 words, a one-sentence \
description, and an "intro": one sentence that tells a reader what the files in it are about."""

FILE_CATALOGUE_INSTRUCTION = """You are writing the catalogue of an Open Knowledge Format (OKF) \
knowledge base. Each uploaded file stays unchanged; you write the metadata a reader sees next to it.
For every file in the batch, return one entry with:
- "id": the file id
- "folder": the id of the folder it belongs in
- "title": a short, specific title, unique across the catalogue
- "description": one sentence saying what the file covers
- "tags": up to {tags_per_file} lowercase keywords
- "type": "guide" for steps to follow, "reference" for tables or lookup data, else "concept"
- "summary": two to four sentences with only facts present in the excerpt; an empty string \
when the file has no excerpt
- "related": up to {related_links_per_file} ids of other catalogue files a reader should see next
- "duplicate_of": the id of another catalogue file with the same content, else null
Use only folder and file ids listed below."""


def _rendered_file(file: FileForPrompt) -> str:
    heading = f"[file {file.file_id}] {file.title} (file name: {file.file_name})"
    return f"{heading}\n{file.excerpt}" if file.excerpt else f"{heading}\n(no text excerpt)"


def _rendered_files(files: Sequence[FileForPrompt]) -> str:
    return SECTION_SEPARATOR.join(_rendered_file(file) for file in files)


class FolderPlanPrompt(Prompt):
    name = PromptName.AUTHORING_FOLDER_PLAN

    @override
    def _render(self, request: FrozenModel) -> str:
        plan_request = FolderPlanRequest.model_validate(request)
        instruction = FOLDER_PLAN_INSTRUCTION.format(max_folders=plan_request.max_folders)
        return (
            f"{instruction}\n\nKnowledge base: {plan_request.knowledge_base_title}\n\n"
            f"Files:\n{_rendered_files(plan_request.files)}"
        )


class FileCataloguePrompt(Prompt):
    name = PromptName.AUTHORING_FILE_CATALOGUE

    @override
    def _render(self, request: FrozenModel) -> str:
        catalogue_request = FileCatalogueRequest.model_validate(request)
        instruction = FILE_CATALOGUE_INSTRUCTION.format(
            tags_per_file=catalogue_request.tags_per_file,
            related_links_per_file=catalogue_request.related_links_per_file,
        )
        folders = "\n".join(
            f"[folder {folder.folder_id}] {folder.title}: {folder.description}"
            for folder in catalogue_request.folders
        )
        catalogue = "\n".join(
            f"[catalogue {reference.file_id}] {reference.title}"
            for reference in catalogue_request.catalogue
        )
        return (
            f"{instruction}\n\nFolders:\n{folders}\n\nCatalogue:\n{catalogue}\n\n"
            f"Batch:\n{_rendered_files(catalogue_request.files)}"
        )
