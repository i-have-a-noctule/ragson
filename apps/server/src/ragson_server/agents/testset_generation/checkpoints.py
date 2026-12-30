from abc import ABC, abstractmethod

from ragson_server.agents.testset_generation.schemas import TestsetGenerationCheckpoint


class TestsetGenerationCheckpoints(ABC):
    __test__ = False

    @abstractmethod
    async def load(self, generation_id: str) -> TestsetGenerationCheckpoint | None: ...

    @abstractmethod
    async def save(self, checkpoint: TestsetGenerationCheckpoint) -> None: ...

    @abstractmethod
    async def clear(self, generation_id: str) -> None: ...
