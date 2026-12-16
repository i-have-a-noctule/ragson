import math

from ragson_sdk.embeddings.schemas import EmbeddingVector


def shortened(vector: EmbeddingVector, dimensions: int) -> EmbeddingVector:
    """The first components of a Matryoshka vector, scaled back to a norm of 1.

    A vector that is already shorter stays as it is, so the caller's size check can refuse it.
    """
    if len(vector) < dimensions:
        return vector
    kept = vector[:dimensions]
    norm = math.hypot(*kept)
    return kept if norm == 0 else tuple(component / norm for component in kept)
