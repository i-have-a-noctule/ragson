from ragson_sdk.core.errors import RagSdkError


class EvaluationError(RagSdkError):
    pass


class EvaluationFailedError(EvaluationError):
    pass


class HallucinationDetectorError(EvaluationFailedError):
    pass


class AnswerJudgeError(EvaluationFailedError):
    pass


class CustomEvaluatorError(EvaluationFailedError):
    pass
