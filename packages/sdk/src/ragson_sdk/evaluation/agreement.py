from collections.abc import Sequence

from ragson_sdk.evaluation.text_analysis import extract_figures

MINIMUM_RUNS_FOR_AGREEMENT = 3


def _jaccard_similarity(first: set[str], second: set[str]) -> float | None:
    union = first | second
    if not union:
        return None
    return len(first & second) / len(union)


def cross_strategy_agreement(answers: Sequence[str]) -> list[float | None]:
    if len(answers) < MINIMUM_RUNS_FOR_AGREEMENT:
        return [None] * len(answers)
    figure_sets = [extract_figures(answer) for answer in answers]
    agreements: list[float | None] = []
    for position, figures in enumerate(figure_sets):
        pair_similarities = [
            similarity
            for other_position, other_figures in enumerate(figure_sets)
            if other_position != position
            and (similarity := _jaccard_similarity(figures, other_figures)) is not None
        ]
        agreements.append(
            sum(pair_similarities) / len(pair_similarities) if pair_similarities else None
        )
    return agreements
