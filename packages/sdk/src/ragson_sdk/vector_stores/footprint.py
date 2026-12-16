from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.ingestion.index_options import VectorQuantization

BITS_PER_BYTE = 8
FLOAT32_BITS = 32
BITS_PER_NUMBER = {
    VectorQuantization.NONE: FLOAT32_BITS,
    VectorQuantization.INT8: 8,
    VectorQuantization.BINARY: 1,
}


class VectorFootprint(FrozenModel):
    """An estimate of the vectors alone: no graph links, no text and no overhead of the store."""

    search_memory_bytes: int
    disk_bytes: int


def estimated_footprint(
    *, chunks: int, dimensions: int, quantization: VectorQuantization
) -> VectorFootprint:
    numbers = chunks * dimensions
    search_memory_bytes = numbers * BITS_PER_NUMBER[quantization] // BITS_PER_BYTE
    original_bytes = numbers * FLOAT32_BITS // BITS_PER_BYTE
    is_quantized = quantization is not VectorQuantization.NONE
    return VectorFootprint(
        search_memory_bytes=search_memory_bytes,
        disk_bytes=original_bytes + (search_memory_bytes if is_quantized else 0),
    )
