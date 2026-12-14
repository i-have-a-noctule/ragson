import stat
from datetime import UTC, datetime, timedelta

import jwt
import pytest

from ragson_server.infrastructure.auth.errors import (
    AdminAccountExistsError,
    InvalidSessionTokenError,
)
from ragson_server.infrastructure.auth.password_hasher import BcryptPasswordHasher
from ragson_server.infrastructure.auth.schemas import StoredAdminAccount
from ragson_server.infrastructure.auth.session_tokens import (
    SESSION_SIGNING_KEY_FILE_NAME,
    SESSION_TOKEN_ALGORITHM,
    SESSION_TOKEN_AUDIENCE,
    SESSION_TOKEN_ISSUER,
    SessionTokenCodec,
)
from ragson_server.infrastructure.errors import EmptyKeyFileError
from ragson_server.infrastructure.key_files import read_or_create_key
from tests.conftest import prepared_admin_account_store

FAST_BCRYPT_COST = 4
NOW = datetime(2026, 12, 6, 12, 0, tzinfo=UTC)
PRIVATE_FILE_MODE = 0o600
USERNAME = "bryan"
DATABASE_FILE_NAME = "providers.sqlite3"
SIGNING_KEY = b"k" * 32
REMEMBERED_LIFETIME = timedelta(days=7)
UNREMEMBERED_LIFETIME = timedelta(hours=24)


def build_codec(signing_key: bytes = SIGNING_KEY) -> SessionTokenCodec:
    return SessionTokenCodec(
        signing_key=signing_key,
        remembered_lifetime=REMEMBERED_LIFETIME,
        unremembered_lifetime=UNREMEMBERED_LIFETIME,
    )


def stored_account(username: str = USERNAME) -> StoredAdminAccount:
    return StoredAdminAccount(
        username=username,
        password_hash="hash",
        session_version=1,
        created_at=NOW,
        updated_at=NOW,
    )


def test_a_key_file_is_created_once_with_private_permissions(tmp_path):
    key_path = tmp_path / "auth" / SESSION_SIGNING_KEY_FILE_NAME
    generated_keys = iter([b"first-key", b"second-key"])

    first_read = read_or_create_key(key_path, generate=lambda: next(generated_keys))
    second_read = read_or_create_key(key_path, generate=lambda: next(generated_keys))

    assert first_read == second_read == b"first-key"
    assert stat.S_IMODE(key_path.stat().st_mode) == PRIVATE_FILE_MODE


async def test_the_admin_account_store_keeps_one_account(tmp_path):
    store = prepared_admin_account_store(tmp_path / DATABASE_FILE_NAME)
    assert await store.get() is None

    await store.create(stored_account())
    with pytest.raises(AdminAccountExistsError):
        await store.create(stored_account("second"))

    assert await store.get() == stored_account()
    assert stat.S_IMODE((tmp_path / DATABASE_FILE_NAME).stat().st_mode) == PRIVATE_FILE_MODE


async def test_a_password_update_and_a_sign_out_increment_the_session_version(tmp_path):
    store = prepared_admin_account_store(tmp_path / DATABASE_FILE_NAME)
    await store.create(stored_account())

    after_sign_out = await store.increment_session_version(updated_at=NOW)
    after_password_change = await store.update_password(password_hash="new-hash", updated_at=NOW)

    assert (after_sign_out, after_password_change) == (2, 3)
    account = await store.get()
    assert account is not None
    assert account.password_hash == "new-hash"


def test_the_password_hasher_accepts_only_the_hashed_password():
    hasher = BcryptPasswordHasher(cost=FAST_BCRYPT_COST)
    password_hash = hasher.hash("correct horse battery")

    assert hasher.verify("correct horse battery", password_hash)
    assert not hasher.verify("wrong horse battery", password_hash)
    assert not hasher.verify("correct horse battery", "not-a-bcrypt-hash")


def test_a_session_token_round_trips_and_rejects_a_changed_token():
    codec = build_codec()
    issued = codec.issue(
        username=USERNAME, session_version=3, remember_device=True, now=datetime.now(UTC)
    )

    claims = codec.read(issued.token)
    tampered_token = issued.token[:-2] + ("AA" if issued.token[-2:] != "AA" else "BB")

    assert (claims.username, claims.session_version) == (USERNAME, 3)
    assert claims.expires_at == issued.expires_at.replace(microsecond=0)
    with pytest.raises(InvalidSessionTokenError):
        codec.read(tampered_token)


def test_a_session_token_from_another_key_or_an_expired_one_is_rejected():
    codec = build_codec()
    other_codec = build_codec(signing_key=b"o" * 32)
    expired = codec.issue(
        username=USERNAME, session_version=1, remember_device=True, now=NOW - timedelta(days=30)
    )
    other_key_token = other_codec.issue(
        username=USERNAME, session_version=1, remember_device=True, now=NOW
    ).token

    with pytest.raises(InvalidSessionTokenError):
        codec.read(other_key_token)
    with pytest.raises(InvalidSessionTokenError):
        codec.read(expired.token)


def test_an_unremembered_session_token_lasts_the_short_lifetime():
    codec = build_codec()
    now = datetime.now(UTC)

    remembered = codec.read(
        codec.issue(username=USERNAME, session_version=1, remember_device=True, now=now).token
    )
    unremembered = codec.read(
        codec.issue(username=USERNAME, session_version=1, remember_device=False, now=now).token
    )

    assert remembered.remember_device
    assert remembered.expires_at - remembered.issued_at == REMEMBERED_LIFETIME
    assert not unremembered.remember_device
    assert unremembered.expires_at - unremembered.issued_at == UNREMEMBERED_LIFETIME


def test_a_session_token_without_the_remember_claim_reads_as_remembered():
    now = datetime.now(UTC)
    token_before_the_claim = jwt.encode(
        {
            "sub": USERNAME,
            "ver": 1,
            "iat": now,
            "exp": now + REMEMBERED_LIFETIME,
            "iss": SESSION_TOKEN_ISSUER,
            "aud": SESSION_TOKEN_AUDIENCE,
        },
        SIGNING_KEY,
        algorithm=SESSION_TOKEN_ALGORITHM,
    )

    assert build_codec().read(token_before_the_claim).remember_device


def test_an_empty_key_file_is_an_error_not_a_key(tmp_path):
    key_path = tmp_path / "auth" / SESSION_SIGNING_KEY_FILE_NAME
    key_path.parent.mkdir()
    key_path.write_bytes(b"")

    with pytest.raises(EmptyKeyFileError):
        read_or_create_key(key_path, generate=lambda: b"new-key")


def test_a_key_file_leaves_no_temporary_file_behind(tmp_path):
    key_path = tmp_path / "auth" / SESSION_SIGNING_KEY_FILE_NAME

    read_or_create_key(key_path, generate=lambda: b"first-key")

    assert [path.name for path in key_path.parent.iterdir()] == [SESSION_SIGNING_KEY_FILE_NAME]
