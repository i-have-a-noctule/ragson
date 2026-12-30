import argparse
import asyncio
import getpass
import sys
from collections.abc import Sequence

from pydantic import SecretStr

from ragson_server.application.auth.errors import AdminNotSetUpError, PasswordPolicyError
from ragson_server.application.auth.service import AdminAuthService
from ragson_server.composition import get_admin_account_store, get_admin_auth_service
from ragson_server.infrastructure.auth.errors import AdminAccountStoreError

RESET_PASSWORD_COMMAND = "reset-password"
EXIT_SUCCESS = 0
EXIT_FAILURE = 1
NOTHING_CHANGED = "Nothing changed."


def _fail(message: str) -> int:
    sys.stderr.write(f"{message}\n")
    return EXIT_FAILURE


def _as_sentence(error: Exception) -> str:
    return str(error).capitalize()


def _reset_password(auth: AdminAuthService) -> int:
    password = getpass.getpass("New admin password: ")
    if getpass.getpass("Repeat the new password: ") != password:
        return _fail(f"The passwords do not match. {NOTHING_CHANGED}")
    try:
        username = asyncio.run(auth.reset_password(SecretStr(password)))
    except AdminNotSetUpError:
        return _fail("No admin exists yet. Start Ragson and open the setup link that it prints.")
    except (PasswordPolicyError, AdminAccountStoreError) as error:
        return _fail(f"{_as_sentence(error)}. {NOTHING_CHANGED}")
    sys.stdout.write(f'Password changed for "{username}". Every browser is signed out.\n')
    return EXIT_SUCCESS


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="ragson_server.admin_cli")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser(
        RESET_PASSWORD_COMMAND, help="Set a new admin password and sign out every browser."
    )
    parser.parse_args(argv)
    try:
        asyncio.run(get_admin_account_store().prepare())
        auth = get_admin_auth_service()
    except AdminAccountStoreError as error:
        return _fail(f"{_as_sentence(error)}. Run the command from the repository root.")
    return _reset_password(auth)


if __name__ == "__main__":
    raise SystemExit(main())
