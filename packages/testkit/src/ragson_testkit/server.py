import os
import re
import secrets
import signal
import socket
import subprocess
from collections.abc import Callable, Mapping, Sequence
from pathlib import Path
from time import monotonic, sleep

import httpx
from pydantic import JsonValue, TypeAdapter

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
JOB_DEADLINE_SECONDS = 60.0
PROVIDER_CONNECTION_ID = "env:openai_compatible"
DEFAULT_CHUNKING: JsonValue = {"chunker": "recursive"}
OPEN_DRAFT_STATES = frozenset({"pending", "converting", "composing", "validating", "publishing"})
OPEN_ENTITY_GRAPH_STATES = frozenset({"extracting", "building"})
OPEN_EXPERIMENT_STATES = frozenset({"pending", "running"})

SETUP_LINK_TOKEN = re.compile(r"/setup#token=(\w+)")

JsonObject = dict[str, JsonValue]
NO_OPTIONS: Mapping[str, JsonObject] = {}
JSON_OBJECT = TypeAdapter(JsonObject)
JSON_OBJECTS = TypeAdapter(list[JsonObject])


class ServerDidNotStartError(RuntimeError):
    def __init__(self, log: str) -> None:
        super().__init__(f"the server did not start:\n{log[-SHOWN_LOG_CHARACTERS:]}")


class JobFailedError(RuntimeError):
    pass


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
            # Uvicorn closes a connection after 5 idle seconds, the default limit of httpx too.
            limits=httpx.Limits(keepalive_expiry=2.0),
        )
        self._process = self._started_process()

    @property
    def log(self) -> str:
        """What the terminal of this server shows, of every start."""
        return self._log_path.read_text(encoding="utf-8")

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

    @property
    def setup_token(self) -> str:
        """The token of the last setup link that the terminal shows."""
        return SETUP_LINK_TOKEN.findall(self.log)[-1]

    def create_admin(self, *, username: str, password: str) -> None:
        self._json(
            self.client.post(
                "/auth/setup",
                json={
                    "setup_token": self.setup_token,
                    "username": username,
                    "password": password,
                },
            )
        )

    def publish_documents(self, knowledge_base_id: str, files: Mapping[str, str | bytes]) -> None:
        """Uploads the files as a new knowledge base and publishes it, with no index."""
        path = f"/knowledge-bases/{knowledge_base_id}/draft"
        uploads = [
            ("files", (name, content.encode() if isinstance(content, str) else content))
            for name, content in files.items()
        ]
        self._json(self.client.post(path, files=uploads))
        draft = self._settled(
            lambda: self._json(self.client.get(path)),
            is_open=lambda draft: draft["status"] in OPEN_DRAFT_STATES,
        )
        if draft["status"] != "ready":
            raise JobFailedError(f"the draft is {draft['status']}: {draft.get('error')}")
        self._json(self.client.post(f"{path}/publish"))

    def build_index(
        self,
        knowledge_base_id: str,
        *,
        chunking: JsonValue = DEFAULT_CHUNKING,
        **options: JsonValue,
    ) -> JsonObject:
        """Builds one index and returns it. `replace_default` builds the default one."""
        index_id = self.start_index_build(knowledge_base_id, chunking=chunking, **options)
        index = self.settled_index(knowledge_base_id, index_id)
        if index["status"] != "ready" or index.get("error"):
            raise JobFailedError(f"the index is {index['status']}: {index.get('error')}")
        return index

    def start_index_build(
        self,
        knowledge_base_id: str,
        *,
        chunking: JsonValue = DEFAULT_CHUNKING,
        **options: JsonValue,
    ) -> str:
        submission = self._json(
            self.client.post(
                f"/knowledge-bases/{knowledge_base_id}/indexes",
                json={"chunking": chunking, **options},
            )
        )
        return str(submission["index_id"])

    def settled_index(self, knowledge_base_id: str, index_id: str) -> JsonObject:
        """Waits until the build of the index ends, ready or failed."""
        return self._settled(
            lambda: self._index(knowledge_base_id, index_id),
            is_open=lambda index: index["status"] == "building",
        )

    def indexes(self, knowledge_base_id: str) -> list[JsonObject]:
        """Every index of the knowledge base, of every embedding model."""
        response = self.client.get(
            f"/knowledge-bases/{knowledge_base_id}/indexes",
            params={"every_embedding_model": True},
        )
        return JSON_OBJECTS.validate_python(_succeeded(response).json())

    def _index(self, knowledge_base_id: str, index_id: str) -> JsonObject:
        return next(
            index for index in self.indexes(knowledge_base_id) if index["index_id"] == index_id
        )

    def build_entity_graph(self, knowledge_base_id: str, index_id: str) -> JsonObject:
        """Reads the facts with the chat model and waits for the graph of the index."""
        path = f"/knowledge-bases/{knowledge_base_id}/indexes/{index_id}/entity-graph"
        self._json(self.client.post(path, json={"extractor": "model"}))
        graph = self._settled(
            lambda: self._json(self.client.get(path)),
            is_open=lambda graph: graph["status"] in OPEN_ENTITY_GRAPH_STATES,
        )
        if graph["status"] != "ready":
            raise JobFailedError(f"the entity graph is {graph['status']}: {graph.get('error')}")
        return graph

    def ask(
        self, knowledge_base_id: str, *, strategy: str = "simple", **options: JsonValue
    ) -> httpx.Response:
        """Asks how long a refund takes. The caller reads the status, because some ask in vain."""
        return self.client.post(
            "/rag/execute",
            json={
                "query": "How long does a refund take?",
                "strategy": strategy,
                "knowledge_base_ids": [knowledge_base_id],
                **options,
            },
        )

    def create_testset(self, knowledge_base_id: str, cases: Sequence[JsonObject]) -> str:
        testset = self._json(
            self.client.post(
                "/testsets",
                json={
                    "name": f"Questions of {knowledge_base_id}",
                    "knowledge_base_ids": [knowledge_base_id],
                    "cases": list(cases),
                },
            )
        )
        return str(testset["testset_id"])

    def run_experiment(
        self,
        *,
        knowledge_base: str,
        testset: str,
        contenders: Mapping[str, str],
        contender_options: Mapping[str, JsonObject] = NO_OPTIONS,
        **options: JsonValue,
    ) -> JsonObject:
        """Compares one Simple contender for each answer model and waits for the end."""
        experiment_id = self.start_experiment(
            knowledge_base=knowledge_base,
            testset=testset,
            contenders=contenders,
            contender_options=contender_options,
            **options,
        )
        return self.settled_experiment(experiment_id)

    def start_experiment(
        self,
        *,
        knowledge_base: str,
        testset: str,
        contenders: Mapping[str, str],
        contender_options: Mapping[str, JsonObject] = NO_OPTIONS,
        **options: JsonValue,
    ) -> str:
        submission = self._json(
            self.client.post(
                "/experiments",
                json={
                    "name": f"Comparison on {knowledge_base}",
                    "knowledge_base_id": knowledge_base,
                    "testset_id": testset,
                    "contenders": [
                        {
                            "contender_id": contender_id,
                            "strategy": "simple",
                            "providers": {
                                "llm": {"connection_id": PROVIDER_CONNECTION_ID, "model": model}
                            },
                            **contender_options.get(contender_id, {}),
                        }
                        for contender_id, model in contenders.items()
                    ],
                    # The hallucination check downloads a local model.
                    "scoring": {"hallucination_check": False},
                    **options,
                },
            )
        )
        return str(submission["experiment_id"])

    def settled_experiment(self, experiment_id: str) -> JsonObject:
        return self._settled(
            lambda: self._json(self.client.get(f"/experiments/{experiment_id}")),
            is_open=lambda experiment: experiment["status"] in OPEN_EXPERIMENT_STATES,
        )

    def _settled(
        self, read: Callable[[], JsonObject], *, is_open: Callable[[JsonObject], bool]
    ) -> JsonObject:
        deadline = monotonic() + JOB_DEADLINE_SECONDS
        while is_open(job := read()):
            if monotonic() > deadline:
                raise JobFailedError(f"the job did not end in {JOB_DEADLINE_SECONDS} s: {job}")
            sleep(POLL_SECONDS)
        return job

    def _json(self, response: httpx.Response) -> JsonObject:
        return JSON_OBJECT.validate_python(_succeeded(response).json())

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
                httpx.get(f"{self.base_url}/auth/session").raise_for_status()
            except httpx.HTTPError:
                sleep(POLL_SECONDS)
            else:
                return
        process.kill()
        process.wait()
        raise ServerDidNotStartError(self.log)


def _succeeded(response: httpx.Response) -> httpx.Response:
    if response.is_error:
        raise JobFailedError(f"{response.request.url.path}: {response.status_code} {response.text}")
    return response


def server_environment(*, stack: TestStack, lane: Lane) -> dict[str, str]:
    """The settings of a server that uses the test stores and one lane as its only provider."""
    return {
        # The bootstrap deletes every collection whose knowledge base is not on its own disk, so
        # it would delete the data of the other tests.
        "BOOTSTRAP_ON_STARTUP": "false",
        "TEST_CONNECTIONS_ON_STARTUP": "false",
        "FETCH_LIVE_MODEL_BENCHMARKS": "false",
        "FETCH_VERCEL_AI_GATEWAY_CATALOG": "false",
        "FETCH_SUBSCRIPTION_MODEL_CATALOG": "false",
        "STARTUP_BANNER": "false",
        # An experiment of an MCP tool always checks hallucinations, and its model is a download.
        "HF_HUB_OFFLINE": "1",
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
        "DEFAULT_CONNECTION_ID": PROVIDER_CONNECTION_ID,
        "RERANK_CONNECTION_ID": PROVIDER_CONNECTION_ID,
        "CHAT_MODEL": "careful",
        "EMBEDDING_MODEL": "topic-embedding",
        "DECISION_MODEL": "topic-judge",
        "RERANK_MODEL": "topic-rerank",
        "PROVIDER_MAX_ATTEMPTS": "2",
        # One text in each request, so a provider can fail after a part of an index is written.
        "EMBEDDING_BATCH_SIZE": "1",
    }


def _free_port() -> int:
    with socket.create_server((LOCAL_HOST, 0)) as listener:
        return int(listener.getsockname()[1])
