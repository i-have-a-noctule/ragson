from dataclasses import replace

from rag_sdk.strategies.schemas import ProviderProvenance
from rag_server.application.providers.errors import (
    MissingProviderRoleError,
    ModelCannotCallToolsError,
)
from rag_server.application.providers.model_listing import tool_calling_support
from rag_server.application.providers.role_schemas import (
    ProviderRole,
    ProviderSelection,
    ProviderSelections,
)
from rag_server.application.providers.schemas import (
    ModelVerificationStatus,
    ResolvedProviders,
    ResolvedProvidersKey,
    ResolvedRoleKey,
)
from rag_server.application.providers.service import ProviderConnectionService
from rag_server.config import Settings
from rag_server.infrastructure.local_models.errors import LocalModelNotDownloadedError
from rag_server.logging_config import get_logger

logger = get_logger(__name__)


class ProviderSelectionResolver:
    def __init__(self, *, connections: ProviderConnectionService, settings: Settings) -> None:
        self._connections = connections
        self._settings = settings

    def resolve(self, selections: ProviderSelections) -> ResolvedProviders:
        llm = self._required(ProviderRole.LLM, selections.llm)
        embedding = self._required(ProviderRole.EMBEDDING, selections.embedding)
        judge_llm = self._resolved_judge(selections.judge_llm, llm)
        rerank = self._resolved_rerank(selections.rerank)
        decision = self._optional(ProviderRole.DECISION, selections.decision)
        key = ResolvedProvidersKey(
            llm=llm, judge_llm=judge_llm, embedding=embedding, rerank=rerank, decision=decision
        )
        return ResolvedProviders(key=key, provenance=self._provenance(key))

    def resolve_embedding(self, selection: ProviderSelection | None) -> ResolvedRoleKey:
        return self._required(ProviderRole.EMBEDDING, selection)

    def resolve_decision(self, selection: ProviderSelection | None) -> ResolvedRoleKey | None:
        return self._optional(ProviderRole.DECISION, selection)

    def resolve_language_model(self, selection: ProviderSelection | None) -> ResolvedRoleKey:
        return self._required(ProviderRole.LLM, selection)

    def resolve_tool_calling_language_model(
        self, selection: ProviderSelection | None
    ) -> ResolvedRoleKey:
        key = self.resolve_language_model(selection)
        provider_type = self._connections.get_connection(key.connection_id).provider_type
        cannot_call_tools = tool_calling_support(provider_type, key.model) is False
        if cannot_call_tools:
            raise ModelCannotCallToolsError(model=key.model)
        return key

    def _required(
        self, role: ProviderRole, explicit_selection: ProviderSelection | None
    ) -> ResolvedRoleKey:
        resolved = self._optional(role, explicit_selection)
        if resolved is None:
            raise MissingProviderRoleError(role=role)
        return resolved

    def _optional(
        self, role: ProviderRole, explicit_selection: ProviderSelection | None
    ) -> ResolvedRoleKey | None:
        selection = explicit_selection or self._connections.default_selection(role).selection
        if selection is None:
            return None
        resolved = self._connections.validate_selection(role, selection)
        verification = self._connections.verify_selection(role, selection)
        if verification is not None and verification.status is ModelVerificationStatus.UNVERIFIED:
            logger.warning(
                "provider_model_unverified",
                role=role.value,
                connection_id=selection.connection_id,
                model=selection.model,
                reason=verification.reason,
            )
        return resolved

    def _resolved_rerank(
        self, explicit_selection: ProviderSelection | None
    ) -> ResolvedRoleKey | None:
        if explicit_selection is not None:
            return self._optional(ProviderRole.RERANK, explicit_selection)
        try:
            return self._optional(ProviderRole.RERANK, None)
        except LocalModelNotDownloadedError as error:
            logger.info("default_reranker_not_downloaded", model_id=error.model_id)
            return None

    def _resolved_judge(
        self, explicit_selection: ProviderSelection | None, llm: ResolvedRoleKey
    ) -> ResolvedRoleKey:
        judge_llm = self._optional(ProviderRole.JUDGE_LLM, explicit_selection)
        if judge_llm is not None:
            return judge_llm
        llm_default = self._connections.default_selection(ProviderRole.LLM)
        llm_uses_environment_default = (
            llm_default.source == "environment"
            and llm_default.selection is not None
            and llm_default.selection.connection_id == llm.connection_id
        )
        if self._settings.judge_model and llm_uses_environment_default:
            judge_on_llm_connection = ProviderSelection(
                connection_id=llm.connection_id, model=self._settings.judge_model
            )
            judge_llm = self._connections.validate_selection(
                ProviderRole.JUDGE_LLM, judge_on_llm_connection
            )
            return replace(judge_llm, via_fallback=True)
        return replace(llm, via_fallback=True)

    def _provenance(self, key: ResolvedProvidersKey) -> tuple[ProviderProvenance, ...]:
        role_keys: list[tuple[ProviderRole, ResolvedRoleKey]] = [
            (ProviderRole.LLM, key.llm),
            (ProviderRole.JUDGE_LLM, key.judge_llm),
            (ProviderRole.EMBEDDING, key.embedding),
        ]
        if key.rerank is not None:
            role_keys.append((ProviderRole.RERANK, key.rerank))
        if key.decision is not None:
            role_keys.append((ProviderRole.DECISION, key.decision))
        return tuple(self._role_provenance(role, role_key) for role, role_key in role_keys)

    def _role_provenance(self, role: ProviderRole, role_key: ResolvedRoleKey) -> ProviderProvenance:
        connection = self._connections.get_connection(role_key.connection_id)
        return ProviderProvenance(
            role=role.value,
            connection_id=role_key.connection_id,
            provider_type=connection.provider_type.value,
            model=role_key.model,
            via_fallback=role_key.via_fallback,
        )
