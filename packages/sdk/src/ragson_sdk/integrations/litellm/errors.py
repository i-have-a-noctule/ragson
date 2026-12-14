from ragson_sdk.core.errors import RagSdkError


class ModelGatewayCallbacksRegisteredError(RagSdkError):
    def __init__(self) -> None:
        super().__init__("litellm callbacks must stay empty; tracing is done by the SDK bases")
