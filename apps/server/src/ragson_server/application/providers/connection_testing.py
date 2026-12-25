import asyncio
from collections.abc import Collection, Mapping
from datetime import UTC, datetime
from time import perf_counter
from typing import assert_never

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.call_attempts import overridden_call_attempts
from ragson_sdk.core.errors import RagSdkError
from ragson_sdk.core.latency import LATENCY_DECIMAL_PLACES, elapsed_milliseconds_since
from ragson_sdk.core.redaction import redact_secrets
from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.decisions.schemas import DecisionQuestion, DecisionRequest
from ragson_sdk.embeddings.schemas import EmbeddingRequest
from ragson_sdk.language_models.schemas import ChatMessage, CompletionRequest
from ragson_sdk.reranking.schemas import RerankRequest, RerankStatus
from ragson_server.application.providers.connection_failures import failure_cause_of
from ragson_server.application.providers.errors import (
    LiveModelListingError,
    ProviderError,
    RerankProbeFallbackError,
)
from ragson_server.application.providers.factory import ProviderFactory
from ragson_server.application.providers.schemas import (
    DraftConnectionTestRequest,
    ProviderConnectionView,
)
from ragson_server.application.providers.service import (
    LOCAL_CONNECTION_ID,
    ProviderConnectionService,
)
from ragson_server.infrastructure.catalogs.provider_catalog import provider_type_spec
from ragson_server.infrastructure.catalogs.schemas import (
    ProviderCapability,
    ProviderConnection,
    ProviderCredentials,
)
from ragson_server.infrastructure.connections.credentials import (
    configured_model_ids,
    secret_values_for_redaction,
)
from ragson_server.infrastructure.connections.errors import ConnectionManagementError
from ragson_server.infrastructure.connections.schemas import (
    ConnectionCheck,
    ConnectionState,
    ConnectionStatus,
)
from ragson_server.infrastructure.local_models.errors import LocalModelError
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

PROBE_TEXT = "ragson is the best platform to test rag pipelines"
PROBE_ATTEMPTS = 1
PROBE_QUESTION = "What is the capital of France? Answer with the name only."
PROBE_GENERATION_OPTIONS: JsonObject = {"max_tokens": 64}
PROBE_RERANK_QUERY = "Which tool compares RAG pipelines?"
PROBE_PASSAGES = (
    "Ragson compares RAG pipelines on the same questions.",
    "Bread needs flour, water, salt and yeast.",
    "The Pacific is the largest ocean.",
    "A bicycle has two wheels.",
)
PROBE_DECISION_REQUEST = DecisionRequest(
    context={"text": PROBE_TEXT},
    questions=(
        DecisionQuestion(
            question_id="names_rag",
            instructions="Does the text name RAG?",
            criteria={"true": "yes", "false": "no"},
        ),
    ),
)
PROBE_CHUNKS = tuple(
    RetrievedChunk(
        chunk_id=f"probe-{position}",
        knowledge_base_id="probe",
        concept_path=f"probe/{position}",
        ordinal=position,
        text=probe_text,
        content_hash=probe_text,
        score=0.0,
    )
    for position, probe_text in enumerate(PROBE_PASSAGES)
)
PROBE_FAILURES = (RagSdkError, ConnectionManagementError, LocalModelError, ProviderError)

_test_locks_by_connection: dict[str, asyncio.Lock] = {}


async def _run_probe(
    factory: ProviderFactory,
    credentials: ProviderCredentials,
    capability: ProviderCapability,
    model: str,
) -> str | None:
    match capability:
        case ProviderCapability.LLM:
            language_model = factory.build_language_model(
                credentials, model, tracing=None, generation_options=PROBE_GENERATION_OPTIONS
            )
            completion = await language_model.complete(
                CompletionRequest(messages=(ChatMessage.user(PROBE_QUESTION),))
            )
            return completion.text.strip()
        case ProviderCapability.EMBEDDING:
            embedding_model = await run_blocking(
                BlockingPool.FILES_AND_CPU,
                factory.build_embedding_model,
                credentials,
                model,
                tracing=None,
            )
            await embedding_model.embed(EmbeddingRequest(texts=(PROBE_TEXT,), input_type="query"))
        case ProviderCapability.RERANK:
            reranker = await run_blocking(
                BlockingPool.FILES_AND_CPU, factory.build_reranker, credentials, model, tracing=None
            )
            rerank_result = await reranker.rerank(
                RerankRequest(
                    query=PROBE_RERANK_QUERY, chunks=PROBE_CHUNKS, top_k=len(PROBE_CHUNKS)
                )
            )
            if rerank_result.status is RerankStatus.FALLBACK:
                raise RerankProbeFallbackError(rerank_result.error or "rerank fell back")
        case ProviderCapability.DECISION:
            decision_model = factory.build_decision_model(credentials, model, tracing=None)
            await decision_model.decide(PROBE_DECISION_REQUEST)
        case ProviderCapability.DOCUMENT_PARSER:
            raise TypeError("a document parser is checked without a model")
        case _:
            assert_never(capability)
    return None


async def _model_probe_check(
    factory: ProviderFactory,
    credentials: ProviderCredentials,
    capability: ProviderCapability,
    model: str,
) -> ConnectionCheck:
    started = perf_counter()
    try:
        answer = await _run_probe(factory, credentials, capability, model)
    except PROBE_FAILURES as error:
        return ConnectionCheck(
            check_name=capability.value,
            succeeded=False,
            model=model,
            error=redact_secrets(str(error), secret_values_for_redaction(credentials)),
            failure_cause=failure_cause_of(error),
        )
    return ConnectionCheck(
        check_name=capability.value,
        succeeded=True,
        model=model,
        latency_ms=round(elapsed_milliseconds_since(started), LATENCY_DECIMAL_PLACES),
        answer=answer,
    )


async def _live_listing_check(
    factory: ProviderFactory, credentials: ProviderCredentials, capability: ProviderCapability
) -> ConnectionCheck:
    started = perf_counter()
    try:
        await factory.fetch_live_model_ids(credentials, capability)
    except LiveModelListingError as error:
        return ConnectionCheck(
            check_name=capability.value,
            succeeded=False,
            error=str(error),
            failure_cause=failure_cause_of(error),
        )
    return ConnectionCheck(
        check_name=capability.value,
        succeeded=True,
        latency_ms=round(elapsed_milliseconds_since(started), LATENCY_DECIMAL_PLACES),
    )


async def _document_parser_check(
    factory: ProviderFactory, credentials: ProviderCredentials
) -> ConnectionCheck:
    """Reads no document, so a test of a paid parser is free."""
    capability = ProviderCapability.DOCUMENT_PARSER
    started = perf_counter()
    try:
        await factory.build_document_parser(credentials, None, tracing=None).check()
    except PROBE_FAILURES as error:
        return ConnectionCheck(
            check_name=capability.value,
            succeeded=False,
            error=redact_secrets(str(error), secret_values_for_redaction(credentials)),
            failure_cause=failure_cause_of(error),
        )
    return ConnectionCheck(
        check_name=capability.value,
        succeeded=True,
        latency_ms=round(elapsed_milliseconds_since(started), LATENCY_DECIMAL_PLACES),
    )


async def _capability_check(
    factory: ProviderFactory,
    credentials: ProviderCredentials,
    capability: ProviderCapability,
    model: str | None,
) -> ConnectionCheck | None:
    """None when there is no model to test: nothing ran, so nothing failed."""
    if capability is ProviderCapability.DOCUMENT_PARSER:
        return await _document_parser_check(factory, credentials)
    if model:
        return await _model_probe_check(factory, credentials, capability, model)
    spec = provider_type_spec(credentials.connection.provider_type)
    if spec.supports_live_model_listing:
        return await _live_listing_check(factory, credentials, capability)
    return None


def _aggregate_state(checks: tuple[ConnectionCheck, ...]) -> ConnectionState:
    if not checks:
        return ConnectionState.UNVERIFIED
    succeeded_checks = [check for check in checks if check.succeeded]
    if len(succeeded_checks) == len(checks):
        return ConnectionState.OK
    if not succeeded_checks:
        return ConnectionState.FAILING
    return ConnectionState.DEGRADED


def _model_to_test(
    credentials: ProviderCredentials,
    capability: ProviderCapability,
    models: Mapping[ProviderCapability, str],
) -> str | None:
    chosen_model = models.get(capability)
    if chosen_model:
        return chosen_model
    return next(iter(configured_model_ids(credentials.connection.settings, capability)), None)


async def probe_connection(
    credentials: ProviderCredentials,
    factory: ProviderFactory,
    models: Mapping[ProviderCapability, str],
    *,
    capabilities: Collection[ProviderCapability],
    kept_checks: tuple[ConnectionCheck, ...] = (),
) -> ConnectionStatus:
    with overridden_call_attempts(PROBE_ATTEMPTS):
        outcomes = [
            await _capability_check(
                factory, credentials, capability, _model_to_test(credentials, capability, models)
            )
            for capability in sorted(capabilities)
        ]
    checks = (*kept_checks, *(check for check in outcomes if check is not None))
    return ConnectionStatus(
        state=_aggregate_state(checks),
        checked_at=datetime.now(UTC) if checks else None,
        checks=checks,
    )


async def run_connection_test(
    connection_id: str,
    requested_models: Mapping[ProviderCapability, str],
    *,
    connections: ProviderConnectionService,
    factory: ProviderFactory,
) -> ConnectionStatus:
    """A request that names models tests only their capabilities and keeps the other checks.

    Tests of one connection run one at a time, because each one saves the whole status.
    """
    async with _test_locks_by_connection.setdefault(connection_id, asyncio.Lock()):
        credentials = await connections.get_credentials(connection_id)
        enabled = credentials.connection.enabled_capabilities
        tested = enabled & requested_models.keys() if requested_models else enabled
        models = {
            **await connections.default_models_for_connection(connection_id),
            **requested_models,
        }
        stored_status = await connections.connection_status(connection_id)
        status = await probe_connection(
            credentials,
            factory,
            models,
            capabilities=tested,
            kept_checks=tuple(
                check for check in stored_status.checks if check.check_name in enabled - tested
            ),
        )
        await connections.save_status(connection_id, status)
    logger.info("provider_connection_tested", connection_id=connection_id, state=status.state.value)
    return status


def _is_saved_as_is(
    request: DraftConnectionTestRequest, draft: ProviderConnection, saved: ProviderConnection
) -> bool:
    return (
        not request.secrets
        and draft.provider_type == saved.provider_type
        and draft.settings == saved.settings
        and draft.enabled_capabilities == saved.enabled_capabilities
    )


async def run_draft_connection_test(
    request: DraftConnectionTestRequest,
    *,
    connections: ProviderConnectionService,
    factory: ProviderFactory,
) -> ConnectionStatus:
    edited_connection_id = request.edited_connection_id
    credentials = await connections.draft_credentials(
        request.draft, edited_connection_id=edited_connection_id
    )
    if edited_connection_id is not None and _is_saved_as_is(
        request, credentials.connection, await connections.get_connection(edited_connection_id)
    ):
        return await run_connection_test(
            edited_connection_id, {}, connections=connections, factory=factory
        )
    models = (
        await connections.default_models_for_connection(edited_connection_id)
        if edited_connection_id is not None
        else {}
    )
    status = await probe_connection(
        credentials,
        factory,
        models,
        capabilities=credentials.connection.enabled_capabilities,
    )
    logger.info(
        "provider_draft_connection_tested",
        provider_type=request.provider_type.value,
        state=status.state.value,
    )
    return status


async def run_and_store_connection_test(
    connection_id: str, *, connections: ProviderConnectionService, factory: ProviderFactory
) -> None:
    try:
        await run_connection_test(connection_id, {}, connections=connections, factory=factory)
    except PROBE_FAILURES:
        logger.exception("provider_connection_test_failed", connection_id=connection_id)
        await connections.save_status(
            connection_id,
            ConnectionStatus(state=ConnectionState.FAILING, checked_at=datetime.now(UTC)),
        )


async def _is_testable_without_input(
    view: ProviderConnectionView, connections: ProviderConnectionService
) -> bool:
    if provider_type_spec(view.provider_type).supports_live_model_listing:
        return True
    default_models = await connections.default_models_for_connection(view.connection_id)
    return all(
        capability is ProviderCapability.DOCUMENT_PARSER
        or capability in default_models
        or configured_model_ids(view.settings, capability)
        for capability in view.enabled_capabilities
    )


async def probe_read_only_provider_connections(
    *,
    connections: ProviderConnectionService,
    factory: ProviderFactory,
    stop_requested: asyncio.Event,
) -> int:
    tested_connection_ids = [
        view.connection_id
        for view in await connections.list_connections()
        if not view.editable
        and view.connection_id != LOCAL_CONNECTION_ID
        and await _is_testable_without_input(view, connections)
    ]
    tested_count = 0
    for connection_id in tested_connection_ids:
        if stop_requested.is_set():
            break
        await run_and_store_connection_test(connection_id, connections=connections, factory=factory)
        tested_count += 1
    return tested_count
