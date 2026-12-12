from fastapi import Depends

from ragson_server.application.prompts.service import PromptLibraryService
from ragson_server.composition import get_app_database
from ragson_server.infrastructure.app_database.base import AppDatabase


def get_prompt_library(
    app_database: AppDatabase = Depends(get_app_database),
) -> PromptLibraryService:
    return PromptLibraryService(store=app_database.prompts)
