from collections.abc import Sequence
from typing import override

from ragson_sdk.chunking.base import Chunker
from ragson_sdk.chunking.schemas import ChunkerName, SemanticChunking, TextSection, TextSplit
from ragson_sdk.chunking.text_splitting import (
    RECURSIVE_SEPARATORS,
    SENTENCE_JOINER,
    cosine_distance,
    merge_pieces,
    percentile,
    split_recursively,
    split_sentences,
)
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.embeddings.base import EmbeddingModel
from ragson_sdk.embeddings.schemas import EmbeddingRequest, EmbeddingVector
from ragson_sdk.knowledge.schemas import ConceptDoc
from ragson_sdk.tracing.base import TracingRuntime

MINIMUM_SENTENCES_FOR_TOPIC_SHIFT = 2
NO_OVERLAP = 0


class SemanticChunker(Chunker):
    name = ChunkerName.SEMANTIC

    def __init__(
        self,
        *,
        config: SemanticChunking,
        embedding_model: EmbeddingModel,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._config = config
        self._embedding_model = embedding_model

    @override
    async def _split(self, concept: ConceptDoc) -> TextSplit:
        sentences = await run_blocking(BlockingPool.FILES_AND_CPU, split_sentences, concept.body)
        if len(sentences) < MINIMUM_SENTENCES_FOR_TOPIC_SHIFT:
            pieces = self._within_limit(concept.body.strip())
            return TextSplit(sections=tuple(TextSection(text=piece) for piece in pieces))
        embedding = await self._embedding_model.embed(
            EmbeddingRequest(texts=self._sentence_windows(sentences), input_type="document")
        )
        sections = await run_blocking(
            BlockingPool.FILES_AND_CPU, self._topic_sections, sentences, embedding.vectors
        )
        return TextSplit(sections=sections, usage=embedding.usage)

    def _topic_sections(
        self, sentences: list[str], window_vectors: Sequence[EmbeddingVector]
    ) -> tuple[TextSection, ...]:
        return tuple(
            TextSection(text=piece)
            for group in self._group_by_topic_shift(sentences, window_vectors)
            for merged in merge_pieces(
                group, SENTENCE_JOINER, self._config.max_chunk_characters, NO_OVERLAP
            )
            for piece in self._within_limit(merged)
        )

    def _within_limit(self, text: str) -> list[str]:
        """One sentence can be longer than a chunk, such as a table row or a list with no period."""
        maximum_characters = self._config.max_chunk_characters
        if len(text) <= maximum_characters:
            return [text]
        return split_recursively(text, RECURSIVE_SEPARATORS, maximum_characters, NO_OVERLAP)

    def _sentence_windows(self, sentences: list[str]) -> tuple[str, ...]:
        buffer_size = self._config.sentence_buffer_size
        return tuple(
            SENTENCE_JOINER.join(sentences[max(index - buffer_size, 0) : index + buffer_size + 1])
            for index in range(len(sentences))
        )

    def _group_by_topic_shift(
        self, sentences: list[str], window_vectors: Sequence[EmbeddingVector]
    ) -> list[list[str]]:
        distances = [
            cosine_distance(window_vectors[index], window_vectors[index + 1])
            for index in range(len(window_vectors) - 1)
        ]
        threshold = percentile(distances, self._config.breakpoint_percentile)
        groups: list[list[str]] = [[sentences[0]]]
        for next_sentence, distance in zip(sentences[1:], distances, strict=True):
            starts_new_topic = distance > threshold
            if starts_new_topic:
                groups.append([next_sentence])
            else:
                groups[-1].append(next_sentence)
        return groups
