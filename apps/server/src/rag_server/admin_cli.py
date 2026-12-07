import argparse
import getpass
import sys
from collections.abc import Sequence

from pydantic import SecretStr

from rag_server.application.auth.errors import AdminNotSetUpError, PasswordPolicyError
from rag_server.application.auth.service import AdminAuthService
from rag_server.composition import get_admin_auth_service
from rag_server.infrastructure.auth.errors import AdminAccountStoreError

RESET_PASSWORD_COMMAND = "reset-password"
EXIT_SUCCESS = 0
EXIT_FAILURE = 1


def _fail(message: str) -> int:
    sys.stderr.write(f"{message}\n")
    return EXIT_FAILURE


def _reset_password(auth: AdminAuthService) -> int:
    password = getpass.getpass("New admin password: ")
    if getpass.getpass("Repeat the new password: ") != password:
        return _fail("The passwords do not match. Nothing changed.")
    try:
        username = auth.reset_password(SecretStr(password))
    except AdminNotSetUpError:
        return _fail("No admin exists yet. Start the server and open /setup.")
    except PasswordPolicyError as error:
        return _fail(f"{str(error).capitalize()}. Nothing changed.")
    except AdminAccountStoreError as error:
        return _fail(f"{str(error).capitalize()}. Nothing changed.")
    sys.stdout.write(f'Password changed for "{username}". Every browser is signed out.\n')
    return EXIT_SUCCESS


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="rag_server.admin_cli")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser(
        RESET_PASSWORD_COMMAND, help="Set a new admin password and sign out every browser."
    )
    parser.parse_args(argv)
    try:
        auth = get_admin_auth_service()
    except AdminAccountStoreError as error:
        return _fail(f"{str(error).capitalize()}. Run the command from the repository root.")
    return _reset_password(auth)


if __name__ == "__main__":
    raise SystemExit(main())
