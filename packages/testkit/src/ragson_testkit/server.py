import os
import secrets
import signal
import socket
import subprocess
from collections.abc import Mapping
from pathlib import Path
from time import monotonic, sleep

import httpx

from ragson_testkit.stack import REPOSITORY_ROOT, TestStack
from ragson_testkit.wiremock import Lane

LOCAL_HOST = "127.0.0.1"
SERVER_PYTHON = REPOSITORY_ROOT / ".venv" / "bin" / "python"
SERVER_SOURCES = (
    REPOSITORY_ROOT / "packages" / "sdk" / "src",
    REPOSITORY_ROOT / "apps" / "server" / "src",
)
START_DEADLINE_SECONDS = 120.0
STOP_DEADLINE_SECONDS = 30.0
POLL_SECONDS = 0.1
REQUEST_TIMEOUT_SECONDS = 30.0
SHOWN_LOG_CHARACTERS = 4_000


class ServerDidNotStartError(RuntimeError):
    def __init__(self, log: str) -> None:
        super().__init__(f"the server did not start:\n{log[-SHOWN_LOG_CHARACTERS:]}")


class RunningServer:
    """The real server in its own process, configured only with environment variables."""

    def __init__(self, *, directory: Path, environment: Mapping[str, str]) -> None:
        self.data_directory = directory / "data"
        self.admin_token = secrets.token_urlsafe()
        self._directory = directory
        self._log_path = directory / "server.log"
        self._port = _free_port()
        self.base_url = f"http://{LOCAL_HOST}:{self._port}"
        self._environment = {
            "PATH": os.environ["PATH"],
            "HOME": str(directory),
            "PYTHONPATH": os.pathsep.join(map(str, SERVER_SOURCES)),
            "ADMIN_API_TOKEN": self.admin_token,
            **environment,
        }
        self.client = httpx.Client(
            base_url=self.base_url,
            headers={"Authorization": f"Bearer {self.admin_token}"},
            timeout=REQUEST_TIMEOUT_SECONDS,
        )
        self._process = self._started_process()

    def stop(self) -> None:
        """Asks the server to stop, as Docker does, and waits until its jobs are saved."""
        self._end(signal.SIGTERM)

    def kill(self) -> None:
        """Ends the server at once, as a lost machine does."""
        self._end(signal.SIGKILL)

    def restart(self) -> None:
        """Starts the server again on the same port, with the same data and settings."""
        self.stop()
        self._process = self._started_process()

    def close(self) -> None:
        self.stop()
        self.client.close()

    def _end(self, stop_signal: signal.Signals) -> None:
        if self._process.poll() is None:
            self._process.send_signal(stop_signal)
        self._process.wait(STOP_DEADLINE_SECONDS)

    def _started_process(self) -> subprocess.Popen[bytes]:
        with self._log_path.open("ab") as log:
            process = subprocess.Popen(
                [
                    str(SERVER_PYTHON),
                    *("-m", "uvicorn", "ragson_server.main:app"),
                    *("--host", LOCAL_HOST, "--port", str(self._port)),
                ],
                # No .env of the developer is in this folder, and the data stays in it.
                cwd=self._directory,
                env=self._environment,
                stdout=log,
                stderr=subprocess.STDOUT,
            )
        self._wait_until_ready(process)
        return process

    def _wait_until_ready(self, process: subprocess.Popen[bytes]) -> None:
        deadline = monotonic() + START_DEADLINE_SECONDS
        while process.poll() is None and monotonic() < deadline:
            try:
                httpx.get(f"{self.base_url}/health").raise_for_status()
            except httpx.HTTPError:
                sleep(POLL_SECONDS)
            else:
                return
        process.kill()
        process.wait()
        raise ServerDidNotStartError(self._log_path.read_text(encoding="utf-8"))


def server_environment(*, stack: TestStack, lane: Lane) -> dict[str, str]:
    """The settings of a server that uses the test stores and one lane as its only provider."""
    provider = "env:openai_compatible"
    return {
        # The bootstrap deletes every collection whose knowledge base is not on its own disk, so
        # it would delete the data of the other tests.
        "BOOTSTRAP_ON_STARTUP": "false",
        "TEST_CONNECTIONS_ON_STARTUP": "false",
        "FETCH_LIVE_MODEL_BENCHMARKS": "false",
        "FETCH_VERCEL_AI_GATEWAY_CATALOG": "false",
        "STARTUP_BANNER": "false",
        "LITELLM_MODE": "PRODUCTION",
        "VECTOR_STORE_CONNECTION_ID": "env:qdrant",
        "QDRANT_URL": f"http://{stack.address('qdrant', 6333)}",
        "GRAPH_STORE_CONNECTION_ID": "env:memgraph",
        "MEMGRAPH_URI": f"bolt://{stack.address('memgraph', 7687)}",
        "OPENAI_COMPATIBLE_API_BASE": lane.base_url(),
        "OPENAI_COMPATIBLE_API_KEY": "test-key",
        "OPENAI_COMPATIBLE_MODELS": "careful, careless",
        "OPENAI_COMPATIBLE_EMBEDDING_MODELS": "topic-embedding",
        "OPENAI_COMPATIBLE_RERANK_MODELS": "topic-rerank",
        "DEFAULT_CONNECTION_ID": provider,
        "RERANK_CONNECTION_ID": provider,
        "CHAT_MODEL": "careful",
        "EMBEDDING_MODEL": "topic-embedding",
        "DECISION_MODEL": "topic-judge",
        "RERANK_MODEL": "topic-rerank",
        "PROVIDER_MAX_ATTEMPTS": "2",
    }


def _free_port() -> int:
    with socket.create_server((LOCAL_HOST, 0)) as listener:
        return int(listener.getsockname()[1])
