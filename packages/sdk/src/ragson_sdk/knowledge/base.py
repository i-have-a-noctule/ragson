from abc import abstractmethod
from typing import ClassVar, final

from ragson_sdk.core.component import Component
from ragson_sdk.knowledge.errors import UnknownKnowledgeBaseError
from ragson_sdk.knowledge.schemas import (
    KnowledgeBaseLoaderName,
    KnowledgeBaseSource,
    KnowledgeBundle,
)
from ragson_sdk.tracing.schemas import ObservationUpdate, SpanRequest


class KnowledgeBaseLoader(Component):
    family: ClassVar[str] = "knowledge"
    name: ClassVar[KnowledgeBaseLoaderName]

    @final
    def load(self, source: KnowledgeBaseSource) -> KnowledgeBundle:
        if not source.root.is_dir():
            raise UnknownKnowledgeBaseError(knowledge_base_id=source.knowledge_base_id)
        span = SpanRequest(
            name=self.span_name("load"),
            metadata={"component": self.name, "knowledge_base_id": source.knowledge_base_id},
        )
        with self._tracing.span(span) as observation:
            bundle = self._load(source)
            observation.update(
                ObservationUpdate(
                    metadata={"concepts": len(bundle.concepts), "links": len(bundle.links)}
                )
            )
            return bundle

    @abstractmethod
    def _load(self, source: KnowledgeBaseSource) -> KnowledgeBundle: ...
