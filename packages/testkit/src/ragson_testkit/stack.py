import subprocess
from functools import cache
from pathlib import Path

REPOSITORY_ROOT = Path(__file__).resolve().parents[4]
STACK_SCRIPT = REPOSITORY_ROOT / "scripts" / "test-stack.sh"

POSTGRES_CREDENTIALS = "rag:ragpassword123"


class StackNotRunningError(RuntimeError):
    def __init__(self, service: str) -> None:
        super().__init__(
            f"the test service {service!r} is not running: run `make test-up`, "
            f"or `scripts/test-stack.sh up {service}` for an optional store"
        )


@cache
def _published_address(service: str, container_port: int) -> str:
    result = subprocess.run(
        [str(STACK_SCRIPT), "port", service, str(container_port)],
        capture_output=True,
        text=True,
        check=False,
    )
    address = result.stdout.strip()
    if result.returncode != 0 or not address:
        raise StackNotRunningError(service)
    return address


class TestStack:
    """The containers of this checkout. Docker picks each port, so no address is a constant."""

    def address(self, service: str, container_port: int) -> str:
        return _published_address(service, container_port)

    def port(self, service: str, container_port: int) -> int:
        return int(self.address(service, container_port).rpartition(":")[2])

    def postgres_url(self, database: str) -> str:
        address = self.address("postgres-app", 5432)
        return f"postgresql://{POSTGRES_CREDENTIALS}@{address}/{database}"
