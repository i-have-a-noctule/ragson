# SDK Topic Clustering Integration Implementation

## Overview

`ScikitLearnTopicClusterer` implements the `TopicClusterer` port with these pieces:

- TF-IDF vectors
- deterministic average-linkage cosine agglomerative clustering
- c-TF-IDF cluster terms
- per-document top terms
- a rounded similarity matrix
- a silhouette score

## Files to Modify/Create

- `S/integrations/scikit_learn/__init__.py` (new, empty)
- `S/integrations/scikit_learn/topic_clusterer.py` (new): `ScikitLearnTopicClusterer(TopicClusterer)`, with `name = TopicClustererName.SCIKIT_LEARN`
- `S/integrations/scikit_learn/stop_words.py` (new): `SPANISH_STOP_WORDS: frozenset[str]` (about 150 common words). English comes from `sklearn.feature_extraction.text.ENGLISH_STOP_WORDS`.

## Implementation Guidelines

Orientative. Put the pyright suppression header at the top, as in the lettucedetect integration.

```python
SIMILARITY_DECIMALS = 6
TOKEN_PATTERN = r"(?u)\b[^\W\d_][^\W_]{2,}\b"   # words ≥3 chars, not starting with a digit

class ScikitLearnTopicClusterer(TopicClusterer):
    name = TopicClustererName.SCIKIT_LEARN

    @override
    def _cluster(self, request: TopicClusteringRequest) -> TopicClusteringResult:
        texts = [f"{d.title}\n{d.title}\n{d.text}" for d in request.documents]   # title weighted ×2
        vectorizer = TfidfVectorizer(lowercase=True, strip_accents="unicode", token_pattern=TOKEN_PATTERN,
                                     stop_words=sorted(ENGLISH_STOP_WORDS | SPANISH_STOP_WORDS),
                                     sublinear_tf=True, max_df=0.9 if len(texts) > 10 else 1.0, dtype=np.float64)
        matrix = vectorizer.fit_transform(texts)
        vocabulary = vectorizer.get_feature_names_out()
        similarities = np.round(cosine_similarity(matrix), SIMILARITY_DECIMALS)
        np.clip(similarities, 0.0, 1.0, out=similarities)
        raw_labels = self._labels(similarities, request.distance_threshold)
        labels = _canonical_labels(raw_labels)            # relabel by first occurrence in canonical order
        ...
```

`_labels` details:
- With fewer than 2 documents, return `[0] * n`.
- Otherwise call `AgglomerativeClustering(n_clusters=None, metric="precomputed", linkage="average", distance_threshold=threshold).fit_predict(1.0 - similarities)`.
- A precomputed **rounded** distance matrix removes float noise, so the merge order is deterministic for identical input.

The remaining fields:
- `_canonical_labels`: walk the labels in input order and map each new raw label to the next integer. Because the input is already in canonical key order, cluster 0 is the cluster that holds the smallest key.
- `cluster_terms` (c-TF-IDF): for each cluster, sum the TF-IDF rows, then multiply by `log(1 + n_clusters / clusters_containing_term)`. Take the top `top_terms`, breaking score ties alphabetically with `np.lexsort((vocabulary, -scores))`.
- `document_terms`: the top `top_terms` non-zero terms for each row, with the same tie-break.
- `silhouette`: `silhouette_score(1.0 - similarities, labels, metric="precomputed")` when `2 ≤ k ≤ n-1`, otherwise `None`. Round it to 6 decimals.
- Empty vocabulary (every text is stop words or numbers): sklearn raises `ValueError("empty vocabulary")`. Catch exactly that case and return a single cluster with empty terms, an identity similarity matrix and `silhouette=None`. This sends the composer to the heading-tree fallback.

Return plain Python tuples of floats and strings (`tolist()`), never numpy types, because the DTOs are pydantic and frozen.

## Dependencies

- Module 01 (`topic-clustering` extra: `scikit-learn`, `numpy`).
- Module 03 port `S/authoring/clustering.py`.

## Integration Notes

- The server builds it in `get_bundle_composer` / `build_bundle_composer` (module 06) with a deferred import (`# noqa: PLC0415`).
- The contract that module 03 relies on:
  - `labels[i]` aligns with `request.documents[i]`
  - labels run `0..k-1`, ordered by first appearance
  - `similarities[i][i] == 1.0`
  - every value is in [0, 1]
- The class is stateless, so it is safe to share across threads.
