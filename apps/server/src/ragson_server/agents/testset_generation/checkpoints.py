from abc import ABC, abstractmethod
from typing import override

from ragson_server.agents.testset_generation.schemas import TestsetGenerationCheckpoint


class TestsetGenerationCheckpoints(ABC):
    __test__ = False

    @abstractmethod
    async def load(self, generation_id: str) -> TestsetGenerationCheckpoint | None: ...

    @abstractmethod
    async def save(self, checkpoint: TestsetGenerationCheckpoint) -> None: ...

    @abstractmethod
    async def clear(self, generation_id: str) -> None: ...


class InMemoryTestsetGenerationCheckpoints(TestsetGenerationCheckpoints):
    def __init__(self) -> None:
        self.checkpoints_by_generation: dict[str, TestsetGenerationCheckpoint] = {}

    @override
    async def load(self, generation_id: str) -> TestsetGenerationCheckpoint | None:
        return self.checkpoints_by_generation.get(generation_id)

    @override
    async def save(self, checkpoint: TestsetGenerationCheckpoint) -> None:
        self.checkpoints_by_generation[checkpoint.generation_id] = checkpoint

    @override
    async def clear(self, generation_id: str) -> None:
        self.checkpoints_by_generation.pop(generation_id, None)
