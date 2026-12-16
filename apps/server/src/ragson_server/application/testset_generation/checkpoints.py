from typing import override

from pydantic import ValidationError

from ragson_server.agents.testset_generation.checkpoints import TestsetGenerationCheckpoints
from ragson_server.agents.testset_generation.schemas import TestsetGenerationCheckpoint
from ragson_server.infrastructure.app_database.base import AppDatabaseOpener
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)


class AppDatabaseTestsetGenerationCheckpoints(TestsetGenerationCheckpoints):
    """The checkpoints in the active app database, opened on each call like the other resumes."""

    def __init__(self, *, open_app_database: AppDatabaseOpener) -> None:
        self._open_app_database = open_app_database

    @override
    async def load(self, generation_id: str) -> TestsetGenerationCheckpoint | None:
        async with self._open_app_database() as app_database:
            payload = await app_database.testset_generations.load_checkpoint(generation_id)
        if payload is None:
            return None
        try:
            return TestsetGenerationCheckpoint.model_validate_json(payload)
        except ValidationError as error:
            logger.warning(
                "testset_generation_checkpoint_unreadable",
                generation_id=generation_id,
                reason=type(error).__name__,
            )
            return None

    @override
    async def save(self, checkpoint: TestsetGenerationCheckpoint) -> None:
        async with self._open_app_database() as app_database:
            await app_database.testset_generations.save_checkpoint(
                checkpoint.generation_id, checkpoint.model_dump_json()
            )

    @override
    async def clear(self, generation_id: str) -> None:
        async with self._open_app_database() as app_database:
            await app_database.testset_generations.clear_checkpoint(generation_id)
