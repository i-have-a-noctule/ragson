class TestsetFileError(Exception):
    pass


class TestsetFileFormatError(TestsetFileError, ValueError):
    def __init__(self, reason: str, *, row: int | None = None) -> None:
        self.reason = reason
        self.row = row
        location = f"Row {row}: " if row is not None else ""
        super().__init__(f"{location}{reason}")
