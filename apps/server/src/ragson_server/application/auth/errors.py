class AuthError(Exception):
    pass


class SetupAlreadyCompletedError(AuthError):
    def __init__(self) -> None:
        super().__init__("the admin account already exists; sign in instead")


class InvalidSetupTokenError(AuthError):
    def __init__(self) -> None:
        super().__init__(
            "the setup token is wrong or expired; use the newest setup link in the terminal"
        )


class AdminNotSetUpError(AuthError):
    def __init__(self) -> None:
        super().__init__("no admin account exists yet; open the setup link first")


class InvalidCredentialsError(AuthError):
    def __init__(self) -> None:
        super().__init__("wrong username or password")


class WrongCurrentPasswordError(AuthError):
    def __init__(self) -> None:
        super().__init__("the current password is wrong")


class SessionRejectedError(AuthError):
    def __init__(self, *, reason: str) -> None:
        self.reason = reason
        super().__init__("sign in to continue")


class CredentialPolicyError(AuthError, ValueError):
    pass


class PasswordPolicyError(CredentialPolicyError):
    def __init__(self, *, minimum_characters: int, maximum_bytes: int) -> None:
        self.minimum_characters = minimum_characters
        self.maximum_bytes = maximum_bytes
        super().__init__(
            f"the password must have at least {minimum_characters} characters "
            f"and at most {maximum_bytes} bytes"
        )


class UsernamePolicyError(CredentialPolicyError):
    def __init__(self, *, minimum_characters: int, maximum_characters: int) -> None:
        self.minimum_characters = minimum_characters
        self.maximum_characters = maximum_characters
        super().__init__(
            f"the username must have {minimum_characters} to {maximum_characters} letters, "
            "digits, dots, hyphens or underscores"
        )
