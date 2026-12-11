from fastapi import Depends

from rag_server.application.prompts.service import PromptLibraryService
from rag_server.composition import get_app_database
from rag_server.infrastructure.app_database.base import AppDatabase


def get_prompt_library(
    app_database: AppDatabase = Depends(get_app_database),
) -> PromptLibraryService:
    return PromptLibraryService(store=app_database.prompts)
