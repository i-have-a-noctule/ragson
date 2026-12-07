class AdminAccountStoreError(Exception):
    def __init__(self, *, operation: str, cause: str) -> None:
        self.operation = operation
        super().__init__(f"admin account store {operation} failed: {cause}")


class AdminAccountExistsError(AdminAccountStoreError):
    def __init__(self) -> None:
        super().__init__(operation="create", cause="an admin account already exists")


class AdminAccountMissingError(AdminAccountStoreError):
    def __init__(self, *, operation: str) -> None:
        super().__init__(operation=operation, cause="no admin account exists")


class InvalidSessionTokenError(Exception):
    def __init__(self, *, reason: str) -> None:
        self.reason = reason
        super().__init__(f"invalid session token: {reason}")
