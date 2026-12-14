from collections.abc import Mapping

from ragson_sdk.fusion.base import RankFusion
from ragson_sdk.fusion.fusers.reciprocal_rank import ReciprocalRankFusion
from ragson_sdk.fusion.fusers.relative_score import RelativeScoreFusion
from ragson_sdk.fusion.schemas import RankFusionConfig, RankFusionName
from ragson_sdk.tracing.base import TracingRuntime

RANK_FUSION_CLASSES: Mapping[RankFusionName, type[RankFusion]] = {
    fusion_class.name: fusion_class for fusion_class in (ReciprocalRankFusion, RelativeScoreFusion)
}


def build_rank_fusion(
    config: RankFusionConfig, *, tracing: TracingRuntime | None = None
) -> RankFusion:
    return RANK_FUSION_CLASSES[config.method](config=config, tracing=tracing)
