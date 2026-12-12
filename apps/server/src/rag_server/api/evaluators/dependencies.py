from fastapi import Depends

from rag_server.application.evaluators.service import EvaluatorLibraryService
from rag_server.composition import get_app_database
from rag_server.infrastructure.app_database.base import AppDatabase


def get_evaluator_library(
    app_database: AppDatabase = Depends(get_app_database),
) -> EvaluatorLibraryService:
    return EvaluatorLibraryService(store=app_database.evaluators)
