from pathlib import Path


class EmptyKeyFileError(OSError):
    def __init__(self, *, path: Path) -> None:
        self.path = path
        super().__init__(f"the key file {path} is empty; delete it and restart ragson-server")
