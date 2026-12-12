from ragson_sdk.core.schemas import FrozenModel


class ExecutionTuning(FrozenModel):
    request_timeout_seconds: float
    provider_max_attempts: int
    max_concurrent_runs: int = 8
    random_seed: int
