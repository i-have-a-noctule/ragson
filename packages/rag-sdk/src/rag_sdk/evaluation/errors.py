from rag_sdk.core.errors import RagSdkError


class EvaluationError(RagSdkError):
    pass


class EvaluationFailedError(EvaluationError):
    pass


class HallucinationDetectorError(EvaluationFailedError):
    pass


class CorrectnessJudgeError(EvaluationFailedError):
    pass
