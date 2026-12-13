# pyright: reportMissingTypeStubs=false, reportUnknownMemberType=false, reportUnknownVariableType=false, reportUnknownArgumentType=false, reportAttributeAccessIssue=false, reportArgumentType=false
from collections.abc import Sequence
from typing import override

import numpy as np
from numpy.typing import NDArray
from scipy.sparse import csr_matrix
from sklearn.cluster import AgglomerativeClustering
from sklearn.feature_extraction.text import ENGLISH_STOP_WORDS, TfidfVectorizer
from sklearn.metrics import silhouette_score
from sklearn.metrics.pairwise import cosine_similarity

from ragson_sdk.authoring.clustering import TopicClusterer
from ragson_sdk.authoring.schemas import (
    TopicClustererName,
    TopicClusteringRequest,
    TopicClusteringResult,
)
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.embeddings.base import EmbeddingModel
from ragson_sdk.embeddings.schemas import EmbeddingRequest, EmbeddingVector
from ragson_sdk.lexical.stopwords import ENGLISH_STOPWORDS, SPANISH_STOPWORDS
from ragson_sdk.tracing.base import TracingRuntime

SIMILARITY_DECIMALS = 6
WORDS_OF_THREE_LETTERS_OR_MORE = r"(?u)\b[^\W\d_][^\W_]{2,}\b"
STOP_WORDS = sorted(ENGLISH_STOP_WORDS | ENGLISH_STOPWORDS | SPANISH_STOPWORDS)
COMMON_TERM_DOCUMENT_SHARE = 0.9
MINIMUM_DOCUMENTS_FOR_COMMON_TERM_FILTER = 10
EMPTY_VOCABULARY_MESSAGE = "empty vocabulary"
PRUNED_VOCABULARY_MESSAGE = "no terms remain"
KEEP_EVERY_TERM = 1.0
SINGLE_CLUSTER_LABEL = 0
MINIMUM_DOCUMENTS_TO_CLUSTER = 2
MINIMUM_CLUSTERS_FOR_SILHOUETTE = 2


def _weighted_text(title: str, text: str) -> str:
    return f"{title}\n{title}\n{text}"


def _vectorizer(max_document_share: float) -> TfidfVectorizer:
    return TfidfVectorizer(
        lowercase=True,
        token_pattern=WORDS_OF_THREE_LETTERS_OR_MORE,
        stop_words=STOP_WORDS,
        sublinear_tf=True,
        max_df=max_document_share,
        dtype=np.float64,
    )


def _fitted(texts: Sequence[str]) -> tuple[TfidfVectorizer, csr_matrix] | None:
    has_enough_documents = len(texts) > MINIMUM_DOCUMENTS_FOR_COMMON_TERM_FILTER
    common_term_cutoff = COMMON_TERM_DOCUMENT_SHARE if has_enough_documents else KEEP_EVERY_TERM
    for max_document_share in dict.fromkeys((common_term_cutoff, KEEP_EVERY_TERM)):
        vectorizer = _vectorizer(max_document_share)
        try:
            return vectorizer, csr_matrix(vectorizer.fit_transform(texts))
        except ValueError as error:
            if EMPTY_VOCABULARY_MESSAGE in str(error):
                return None
            if PRUNED_VOCABULARY_MESSAGE not in str(error):
                raise
    return None


def _canonical_labels(raw_labels: Sequence[int]) -> tuple[int, ...]:
    canonical_by_raw: dict[int, int] = {}
    for raw_label in raw_labels:
        canonical_by_raw.setdefault(raw_label, len(canonical_by_raw))
    return tuple(canonical_by_raw[raw_label] for raw_label in raw_labels)


def _top_terms(
    scores: NDArray[np.float64], vocabulary: NDArray[np.str_], count: int
) -> tuple[str, ...]:
    ranked = np.lexsort((vocabulary, -scores))
    return tuple(str(vocabulary[position]) for position in ranked[:count] if scores[position] > 0)


def _cluster_term_scores(
    matrix: csr_matrix, labels: Sequence[int], cluster_count: int
) -> NDArray[np.float64]:
    label_array = np.asarray(labels)
    cluster_matrix = np.vstack(
        [
            np.asarray(matrix[label_array == label].sum(axis=0)).ravel()
            for label in range(cluster_count)
        ]
    )
    clusters_containing_term = np.count_nonzero(cluster_matrix > 0, axis=0)
    rarity = np.log1p(cluster_count / np.maximum(clusters_containing_term, 1))
    return cluster_matrix * rarity


def _single_cluster(document_count: int) -> TopicClusteringResult:
    return TopicClusteringResult(
        labels=(SINGLE_CLUSTER_LABEL,) * document_count,
        cluster_terms=((),),
        document_terms=((),) * document_count,
        similarities=tuple(
            tuple(1.0 if row == column else 0.0 for column in range(document_count))
            for row in range(document_count)
        ),
        silhouette=None,
    )


class ScikitLearnTopicClusterer(TopicClusterer):
    name = TopicClustererName.SCIKIT_LEARN

    @override
    async def _cluster(self, request: TopicClusteringRequest) -> TopicClusteringResult:
        texts = [_weighted_text(document.title, document.text) for document in request.documents]
        fitted = await run_blocking(BlockingPool.FILES_AND_CPU, _fitted, texts)
        if fitted is None:
            return _single_cluster(len(texts))
        await self._load_vectors(request, texts)
        return await run_blocking(BlockingPool.FILES_AND_CPU, self._clustering, request, fitted)

    async def _load_vectors(self, request: TopicClusteringRequest, texts: Sequence[str]) -> None:
        """Override it when the similarities need a model call before the clustering."""
        return

    def _clustering(
        self, request: TopicClusteringRequest, fitted: tuple[TfidfVectorizer, csr_matrix]
    ) -> TopicClusteringResult:
        vectorizer, matrix = fitted
        vocabulary = vectorizer.get_feature_names_out()
        raw_similarities = self._raw_similarities(request, matrix)
        similarities = np.clip(np.round(raw_similarities, SIMILARITY_DECIMALS), 0.0, 1.0)
        np.fill_diagonal(similarities, 1.0)
        labels = _canonical_labels(self._raw_labels(similarities, request.distance_threshold))
        cluster_count = max(labels) + 1
        cluster_scores = _cluster_term_scores(matrix, labels, cluster_count)
        return TopicClusteringResult(
            labels=labels,
            cluster_terms=tuple(
                _top_terms(cluster_scores[label], vocabulary, request.top_terms)
                for label in range(cluster_count)
            ),
            document_terms=tuple(
                _top_terms(matrix[row].toarray().ravel(), vocabulary, request.top_terms)
                for row in range(len(request.documents))
            ),
            similarities=tuple(tuple(float(value) for value in row) for row in similarities),
            silhouette=self._silhouette(similarities, labels, cluster_count),
        )

    def _raw_similarities(
        self, request: TopicClusteringRequest, matrix: csr_matrix
    ) -> NDArray[np.float64]:
        return cosine_similarity(matrix)

    def _raw_labels(
        self, similarities: NDArray[np.float64], distance_threshold: float
    ) -> list[int]:
        document_count = similarities.shape[0]
        if document_count < MINIMUM_DOCUMENTS_TO_CLUSTER:
            return [SINGLE_CLUSTER_LABEL] * document_count
        clustering = AgglomerativeClustering(
            n_clusters=None,
            metric="precomputed",
            linkage="average",
            distance_threshold=distance_threshold,
        )
        return [int(label) for label in clustering.fit_predict(1.0 - similarities)]

    def _silhouette(
        self, similarities: NDArray[np.float64], labels: Sequence[int], cluster_count: int
    ) -> float | None:
        has_comparable_clusters = MINIMUM_CLUSTERS_FOR_SILHOUETTE <= cluster_count < len(labels)
        if not has_comparable_clusters:
            return None
        score = silhouette_score(1.0 - similarities, list(labels), metric="precomputed")
        return round(float(score), SIMILARITY_DECIMALS)


class ScikitLearnEmbeddingTopicClusterer(ScikitLearnTopicClusterer):
    name = TopicClustererName.SCIKIT_LEARN_EMBEDDING

    def __init__(
        self, *, embedding_model: EmbeddingModel, tracing: TracingRuntime | None = None
    ) -> None:
        super().__init__(tracing=tracing)
        self._embedding_model = embedding_model
        self._vectors_by_key: dict[str, EmbeddingVector] = {}

    @override
    async def _load_vectors(self, request: TopicClusteringRequest, texts: Sequence[str]) -> None:
        missing = [
            (document.key, text)
            for document, text in zip(request.documents, texts, strict=True)
            if document.key not in self._vectors_by_key
        ]
        if not missing:
            return
        embedding = await self._embedding_model.embed(
            EmbeddingRequest(texts=tuple(text for _, text in missing), input_type="document")
        )
        self._vectors_by_key.update(
            zip((key for key, _ in missing), embedding.vectors, strict=True)
        )

    @override
    def _raw_similarities(
        self, request: TopicClusteringRequest, matrix: csr_matrix
    ) -> NDArray[np.float64]:
        vectors = np.asarray(
            [self._vectors_by_key[document.key] for document in request.documents],
            dtype=np.float64,
        )
        return cosine_similarity(vectors)
