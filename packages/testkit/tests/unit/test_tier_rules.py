"""The guard of TESTS.md: it reads every test file of the repository.

Catches:
- a test file that names no defect, so nobody knows why it exists
- a test with a branch, a loop or a fixed wait, which can pass without a check
- a guard that finds no file and passes for that reason
- a unit test that reaches the network
"""

import socket
from pathlib import Path

import pytest

from ragson_testkit.plugin import NetworkGuard, NetworkInUnitTestError
from ragson_testkit.stack import REPOSITORY_ROOT
from ragson_testkit.tier_rules import rule_violations

TEST_FILE_PATTERNS = ("packages/*/tests/**/test_*.py", "apps/*/tests/**/test_*.py")
TEST_FILES = sorted(
    path.relative_to(REPOSITORY_ROOT)
    for pattern in TEST_FILE_PATTERNS
    for path in REPOSITORY_ROOT.glob(pattern)
)
GOOD_DOCSTRING = '"""Refunds.\n\nCatches:\n- a lost refund\n"""\n'
UNIT_FILE = Path("packages/sdk/tests/unit/test_refunds.py")
INTEGRATION_FILE = Path("packages/sdk/tests/integration/test_refunds.py")


def test_the_guard_reads_the_test_files_of_every_package() -> None:
    packages = {path.parts[1] for path in TEST_FILES}

    assert packages == {"sdk", "testkit", "server", "cli"}


@pytest.mark.parametrize("path", TEST_FILES, ids=str)
def test_a_test_file_follows_the_rules(path: Path) -> None:
    assert rule_violations(path, (REPOSITORY_ROOT / path).read_text(encoding="utf-8")) == []


@pytest.mark.parametrize(
    ("path", "source", "broken_rule"),
    [
        (UNIT_FILE, '"""Refunds."""\n', "rule 1"),
        (UNIT_FILE, '"""Refunds.\n\nCatches:\n"""\n', "rule 1"),
        (Path("packages/sdk/tests/test_refunds.py"), GOOD_DOCSTRING, "rule 2"),
        (
            UNIT_FILE,
            GOOD_DOCSTRING + "def test_a():\n    with b:\n        for c in d: pass\n",
            "rule 11",
        ),
        (UNIT_FILE, GOOD_DOCSTRING + "async def test_a():\n    if b: assert c\n", "rule 11"),
        (INTEGRATION_FILE, GOOD_DOCSTRING + "def wait():\n    time.sleep(1)\n", "rule 13"),
        (INTEGRATION_FILE, GOOD_DOCSTRING + "async def wait():\n    await sleep(1)\n", "rule 13"),
        (INTEGRATION_FILE, GOOD_DOCSTRING + "from hypothesis import given\n", "rule 17"),
    ],
)
def test_a_broken_rule_is_named(path: Path, source: str, broken_rule: str) -> None:
    violations = rule_violations(path, source)

    assert [violation.partition(":")[0] for violation in violations] == [broken_rule]


def test_a_helper_with_a_loop_breaks_no_rule() -> None:
    source = GOOD_DOCSTRING + "def all_refunds():\n    for a in b: yield a\n"

    assert rule_violations(UNIT_FILE, source) == []


def test_a_network_connection_is_refused_and_remembered() -> None:
    guard = NetworkGuard()
    guard.is_active = True

    with pytest.raises(NetworkInUnitTestError, match=r"TESTS\.md rule 2"):
        guard.audit("socket.connect", (socket.socket, ("127.0.0.1", 5432)))

    assert len(guard.blocked) == 1


def test_a_unix_socket_is_not_the_network() -> None:
    guard = NetworkGuard()
    guard.is_active = True

    guard.audit("socket.connect", (socket.socket, "/var/run/docker.sock"))

    assert guard.blocked == []
