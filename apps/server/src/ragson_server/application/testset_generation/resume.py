from ragson_sdk.core.errors import RagSdkError
from ragson_sdk.knowledge.errors import UnknownKnowledgeBaseError
from ragson_server.application.infrastructure.errors import InfrastructureError
from ragson_server.application.providers.errors import (
    CapabilityNotEnabledError,
    MissingProviderRoleError,
    ModelCannotCallToolsError,
    ModelNotFoundError,
)
from ragson_server.application.testset_generation.service import TestsetGenerationService
from ragson_server.infrastructure.app_database.base import AppDatabaseOpener
from ragson_server.infrastructure.app_database.errors import AppDatabaseError
from ragson_server.infrastructure.connections.errors import (
    InvalidConnectionConfigurationError,
    SecretDecryptionError,
    SecretsStorageUnavailableError,
    UnknownConnectionError,
)
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

RESUME_IMPOSSIBLE_ERRORS = (
    UnknownKnowledgeBaseError,
    MissingProviderRoleError,
    ModelCannotCallToolsError,
    ModelNotFoundError,
    CapabilityNotEnabledError,
    UnknownConnectionError,
    InvalidConnectionConfigurationError,
)
RESUME_POSTPONING_ERRORS = (
    SecretDecryptionError,
    SecretsStorageUnavailableError,
    RagSdkError,
    AppDatabaseError,
    InfrastructureError,
    OSError,
)


async def resume_testset_generations(
    service: TestsetGenerationService, open_app_database: AppDatabaseOpener
) -> None:
    """Continues every generation a stop interrupted; one that can not run again is forgotten."""
    async with open_app_database() as app_database:
        pending_generations = await app_database.testset_generations.list_pending()
    for pending in pending_generations:
        try:
            await service.resume(pending)
        except RESUME_IMPOSSIBLE_ERRORS as error:
            await service.forget_saved_progress(pending.generation_id)
            logger.warning(
                "testset_generation_resume_skipped",
                generation_id=pending.generation_id,
                knowledge_base_id=pending.knowledge_base_id,
                reason=type(error).__name__,
            )
        except RESUME_POSTPONING_ERRORS as error:
            logger.warning(
                "testset_generation_resume_postponed",
                generation_id=pending.generation_id,
                knowledge_base_id=pending.knowledge_base_id,
                reason=type(error).__name__,
            )
