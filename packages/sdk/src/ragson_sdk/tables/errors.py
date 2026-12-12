from ragson_sdk.core.errors import RagSdkError


class TableError(RagSdkError):
    pass


class TableNotFoundError(TableError):
    def __init__(self, *, table_id: str) -> None:
        self.table_id = table_id
        super().__init__(f"table not found: {table_id}")


class ReadOnlyQueryError(TableError):
    def __init__(self, *, reason: str) -> None:
        self.reason = reason
        super().__init__(f"the query was refused: {reason}")


class TableQueryTimeoutError(TableError):
    def __init__(self, *, timeout_seconds: float) -> None:
        self.timeout_seconds = timeout_seconds
        super().__init__(f"the query took longer than {timeout_seconds} seconds")


class InvalidTableQueryError(TableError):
    def __init__(self, *, reason: str) -> None:
        self.reason = reason
        super().__init__(f"the query failed: {reason}")


class TableWriteError(TableError):
    def __init__(self, *, table_id: str, reason: str) -> None:
        self.table_id = table_id
        self.reason = reason
        super().__init__(f"table {table_id} could not be stored: {reason}")
