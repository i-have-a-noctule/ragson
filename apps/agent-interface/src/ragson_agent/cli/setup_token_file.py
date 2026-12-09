from pathlib import Path

SETUP_TOKEN_FILE = Path("auth") / "setup-token"


def read_setup_token(data_directory: Path) -> str | None:
    token_file = data_directory / SETUP_TOKEN_FILE
    try:
        token = token_file.read_text(encoding="utf-8").strip()
    except FileNotFoundError:
        return None
    return token or None
