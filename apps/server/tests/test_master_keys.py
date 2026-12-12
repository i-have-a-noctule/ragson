from cryptography.fernet import Fernet
from pydantic import SecretStr

from ragson_server.infrastructure.connections.master_keys import (
    MASTER_KEY_FILE_NAME,
    resolve_master_keys,
)
from ragson_server.infrastructure.connections.secret_cipher import (
    MASTER_KEY_SEPARATOR,
    build_secret_cipher,
)


def test_a_fresh_install_generates_a_usable_master_key_file(tmp_path):
    key_file = tmp_path / "auth" / MASTER_KEY_FILE_NAME

    master_keys = resolve_master_keys(configured=SecretStr(""), key_file=key_file)

    assert master_keys is not None
    assert key_file.exists()
    assert master_keys.get_secret_value() == key_file.read_text().strip()
    cipher = build_secret_cipher(master_keys)
    assert cipher is not None
    assert cipher.decrypt("usr_1", cipher.encrypt("usr_1", {"api_key": "secret"})) == {
        "api_key": "secret"
    }


def test_configured_keys_stay_first_and_the_file_key_becomes_the_fallback(tmp_path):
    key_file = tmp_path / "auth" / MASTER_KEY_FILE_NAME
    file_key = resolve_master_keys(configured=None, key_file=key_file)
    assert file_key is not None
    configured_key = Fernet.generate_key().decode()

    master_keys = resolve_master_keys(configured=SecretStr(configured_key), key_file=key_file)

    assert master_keys is not None
    assert master_keys.get_secret_value().split(MASTER_KEY_SEPARATOR) == [
        configured_key,
        file_key.get_secret_value(),
    ]


def test_configured_keys_never_create_a_key_file(tmp_path):
    key_file = tmp_path / "auth" / MASTER_KEY_FILE_NAME
    configured_key = Fernet.generate_key().decode()

    master_keys = resolve_master_keys(configured=SecretStr(configured_key), key_file=key_file)

    assert master_keys is not None
    assert master_keys.get_secret_value() == configured_key
    assert not key_file.exists()
