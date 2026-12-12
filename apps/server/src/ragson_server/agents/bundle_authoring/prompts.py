from collections.abc import Sequence
from typing import override

from ragson_sdk.authoring.schemas import FileCatalogueRequest, FileForPrompt, FolderPlanRequest
from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.prompts.base import Prompt
from ragson_sdk.prompts.schemas import PromptName

SECTION_SEPARATOR = "\n\n"

FOLDER_PLAN_INSTRUCTION = """You organise uploaded files into the folders of an Open Knowledge \
Format (OKF) knowledge base. Each file stays unchanged: you only choose folders.
Propose topic folders a reader would browse to find these files, between 1 and the maximum that \
the user message gives.
Name folders by topic, never by source file. Every file must fit one of your folders.
Place a file with no text excerpt by its file name and title.
Give each folder a short id (f1, f2, ...), a title of 1 to 5 words, a description and an intro:
- "description": one sentence that says which files belong in the folder.
- "intro": one sentence that speaks to a reader and tells what they will learn from the files.
Write titles, descriptions and intros in the language of the files."""

FILE_CATALOGUE_INSTRUCTION = """You are writing the catalogue of an Open Knowledge Format (OKF) \
knowledge base. Each uploaded file stays unchanged; you write the metadata a reader sees next to it.
For every file in the batch, return one entry with:
- "id": the file id
- "folder": the id of the folder it belongs in
- "title": a short, specific title. Do not reuse a title from the Catalogue list.
- "description": one sentence saying what the file covers
- "tags": lowercase keywords that a user would search for, including product names and codes. \
The user message gives the maximum number of tags.
- "type": "guide" for steps to follow, "reference" for tables or lookup data, else "concept"
- "summary": two to four sentences with only facts present in the excerpt; an empty string \
when the file has no excerpt
- "related": ids of other catalogue files a reader should see next. The user message gives the \
maximum number of ids.
- "duplicate_of": the id of another catalogue file only when the excerpts show the same text, \
else null. A similar topic is not a duplicate.
Write the title, description, tags and summary in the language of the file.
Use only folder and file ids listed in the user message."""


def _rendered_file(file: FileForPrompt) -> str:
    heading = f"[file {file.file_id}] {file.title} (file name: {file.file_name})"
    return f"{heading}\n{file.excerpt}" if file.excerpt else f"{heading}\n(no text excerpt)"


def _rendered_files(files: Sequence[FileForPrompt]) -> str:
    return SECTION_SEPARATOR.join(_rendered_file(file) for file in files)


class FolderPlanPrompt(Prompt):
    name = PromptName.AUTHORING_FOLDER_PLAN

    @override
    def _instruction(self, request: FrozenModel) -> str:
        return FOLDER_PLAN_INSTRUCTION

    @override
    def _data(self, request: FrozenModel) -> str:
        plan_request = FolderPlanRequest.model_validate(request)
        return (
            f"Knowledge base: {plan_request.knowledge_base_title}\n\n"
            f"Files:\n{_rendered_files(plan_request.files)}\n\n"
            f"Maximum folders: {plan_request.max_folders}"
        )


class FileCataloguePrompt(Prompt):
    name = PromptName.AUTHORING_FILE_CATALOGUE

    @override
    def _instruction(self, request: FrozenModel) -> str:
        return FILE_CATALOGUE_INSTRUCTION

    @override
    def _data(self, request: FrozenModel) -> str:
        catalogue_request = FileCatalogueRequest.model_validate(request)
        folders = "\n".join(
            f"[folder {folder.folder_id}] {folder.title}: {folder.description}"
            for folder in catalogue_request.folders
        )
        catalogue = "\n".join(
            f"[catalogue {reference.file_id}] {reference.title}"
            for reference in catalogue_request.catalogue
        )
        return (
            f"Folders:\n{folders}\n\nCatalogue:\n{catalogue}\n\n"
            f"Batch:\n{_rendered_files(catalogue_request.files)}\n\n"
            f"Maximum tags per file: {catalogue_request.tags_per_file}\n"
            f"Maximum related ids per file: {catalogue_request.related_links_per_file}"
        )
