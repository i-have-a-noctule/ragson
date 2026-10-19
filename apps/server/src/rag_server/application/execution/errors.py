class UnreadableExecutionRecordError(Exception):
    def __init__(self, *, execution_id: str) -> None:
        self.execution_id = execution_id
        super().__init__(f"execution {execution_id} was saved in a format this version cannot read")
