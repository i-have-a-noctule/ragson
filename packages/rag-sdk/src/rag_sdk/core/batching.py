from collections.abc import Iterator, Sequence
from typing import TypeVar

ItemT = TypeVar("ItemT")


def batched[ItemT](items: Sequence[ItemT], size: int) -> Iterator[tuple[ItemT, ...]]:
    for batch_start in range(0, len(items), size):
        yield tuple(items[batch_start : batch_start + size])
