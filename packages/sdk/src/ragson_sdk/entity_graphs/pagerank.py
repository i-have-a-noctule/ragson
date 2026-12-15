from collections.abc import Sequence

DEFAULT_TOLERANCE = 1e-6
MAXIMUM_ITERATIONS = 50

# For each node: its neighbors, each with the weight of the edge.
WeightedNeighbors = Sequence[Sequence[tuple[int, float]]]


def personalized_pagerank(
    neighbors: WeightedNeighbors,
    reset: Sequence[float],
    *,
    damping: float,
    tolerance: float = DEFAULT_TOLERANCE,
    maximum_iterations: int = MAXIMUM_ITERATIONS,
) -> list[float]:
    """The share of a walk that each node gets when it restarts at `reset`.

    `damping` is the chance to follow an edge, so 0.5 restarts after two steps on average. The
    walk restarts too at a node with no neighbor, so the shares always add up to 1. Pure Python
    ranks 200,000 edges in about one second; a larger graph needs scipy behind a port.
    """
    total_reset = sum(reset)
    if total_reset <= 0:
        return [0.0] * len(neighbors)
    restart = [weight / total_reset for weight in reset]
    total_weights = [sum(weight for _, weight in edges) for edges in neighbors]
    shares = list(restart)
    for _ in range(maximum_iterations):
        followed = [0.0] * len(neighbors)
        stranded = 0.0
        for node, share in enumerate(shares):
            if share == 0.0:
                continue
            if total_weights[node] == 0.0:
                stranded += share
                continue
            share_per_weight = share / total_weights[node]
            for neighbor, weight in neighbors[node]:
                followed[neighbor] += share_per_weight * weight
        restart_share = 1 - damping + damping * stranded
        next_shares = [
            damping * followed_share + restart_share * restart_weight
            for followed_share, restart_weight in zip(followed, restart, strict=True)
        ]
        change = sum(abs(new - old) for new, old in zip(next_shares, shares, strict=True))
        shares = next_shares
        if change < tolerance:
            break
    return shares
