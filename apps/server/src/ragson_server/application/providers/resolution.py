from dataclasses import replace

from ragson_sdk.strategies.schemas import ProviderProvenance
from ragson_server.application.providers.errors import (
    MissingEmbeddingConnectionError,
    MissingProviderRoleError,
    ModelCannotCallToolsError,
    ModelCannotReadImagesError,
)
from ragson_server.application.providers.model_listing import tool_calling_support, vision_support
from ragson_server.application.providers.role_schemas import (
    ProviderRole,
    ProviderSelection,
    ProviderSelections,
)
from ragson_server.application.providers.schemas import (
    ModelVerificationStatus,
    ResolvedProviders,
    ResolvedProvidersKey,
    ResolvedRoleKey,
)
from ragson_server.application.providers.service import (
    BROKEN_DEFAULT_ERRORS,
    ProviderConnectionService,
)
from ragson_server.config import Settings
from ragson_server.infrastructure.catalogs.schemas import ProviderCapability
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)


class ProviderSelectionResolver:
    def __init__(self, *, connections: ProviderConnectionService, settings: Settings) -> None:
        self._connections = connections
        self._settings = settings

    async def resolve(self, selections: ProviderSelections) -> ResolvedProviders:
        llm = await self._required(ProviderRole.LLM, selections.llm)
        embedding = await self._required(ProviderRole.EMBEDDING, selections.embedding)
        judge_llm = await self._resolved_with_llm_fallback(
            ProviderRole.JUDGE_LLM, selections.judge_llm, llm, self._settings.judge_model
        )
        enrichment_llm = await self._resolved_with_llm_fallback(
            ProviderRole.ENRICHMENT_LLM,
            selections.enrichment_llm,
            llm,
            self._settings.enrichment_model,
        )
        rerank = await self._resolved_rerank(selections.rerank)
        decision = await self._optional(ProviderRole.DECISION, selections.decision)
        key = ResolvedProvidersKey(
            llm=llm,
            judge_llm=judge_llm,
            enrichment_llm=enrichment_llm,
            embedding=embedding,
            rerank=rerank,
            decision=decision,
            routing_decision=await self._resolved_with_decision_fallback(
                ProviderRole.ROUTING_DECISION, selections.routing_decision, decision
            ),
            rerank_decision=await self._resolved_with_decision_fallback(
                ProviderRole.RERANK_DECISION, selections.rerank_decision, decision
            ),
        )
        return ResolvedProviders(key=key, provenance=await self._provenance(key))

    async def resolve_embedding(self, selection: ProviderSelection | None) -> ResolvedRoleKey:
        return await self._required(ProviderRole.EMBEDDING, selection)

    async def embedding_selection_for(self, model: str, provider_type: str) -> ProviderSelection:
        """A connection that embeds with the model: the role default one when its type matches."""
        role_default = (await self._connections.default_selection(ProviderRole.EMBEDDING)).selection
        embedding_connection_ids = [
            view.connection_id
            for view in await self._connections.list_connections()
            if view.provider_type.value == provider_type
            and ProviderCapability.EMBEDDING in view.enabled_capabilities
        ]
        if role_default is not None and role_default.connection_id in embedding_connection_ids:
            return ProviderSelection(connection_id=role_default.connection_id, model=model)
        if embedding_connection_ids:
            return ProviderSelection(connection_id=embedding_connection_ids[0], model=model)
        raise MissingEmbeddingConnectionError(model=model, provider_type=provider_type)

    async def resolve_decision(self, selection: ProviderSelection | None) -> ResolvedRoleKey | None:
        return await self._optional(ProviderRole.DECISION, selection)

    async def has_default_decision_model(
        self, stage_role: ProviderRole = ProviderRole.DECISION
    ) -> bool:
        """A usable default of the stage role, or of the decision role it falls back to."""
        roles = dict.fromkeys((stage_role, ProviderRole.DECISION))
        for role in roles:
            try:
                if await self._optional(role, None) is not None:
                    return True
            except BROKEN_DEFAULT_ERRORS as error:
                logger.warning("default_decision_model_unusable", role=role, reason=str(error))
        return False

    async def has_default_reranker(self) -> bool:
        """A default rerank model, or a default decision model that reranks instead."""
        has_default_rerank_model = await self._resolved_rerank(None) is not None
        return has_default_rerank_model or await self.has_default_decision_model(
            ProviderRole.RERANK_DECISION
        )

    async def resolve_language_model(self, selection: ProviderSelection | None) -> ResolvedRoleKey:
        return await self._required(ProviderRole.LLM, selection)

    async def resolve_chunk_context_llm(self) -> ResolvedRoleKey:
        """The default that writes the chunk contexts; only a build uses it, never a request."""
        return await self._default_or_llm(
            ProviderRole.CHUNK_CONTEXT_LLM, self._settings.chunk_context_model
        )

    async def resolve_entity_extraction_llm(self) -> ResolvedRoleKey:
        """The default that finds the facts of an entity graph; only a build uses it."""
        return await self._default_or_llm(
            ProviderRole.ENTITY_EXTRACTION_LLM, self._settings.entity_extraction_model
        )

    async def resolve_vision_llm(self, model: str | None = None) -> ResolvedRoleKey:
        """The default that reads pages, or another model of its connection."""
        key = await self._default_or_llm(ProviderRole.VISION_LLM, self._settings.vision_model)
        if model is not None and model != key.model:
            key = await self._required(
                ProviderRole.VISION_LLM,
                ProviderSelection(connection_id=key.connection_id, model=model),
            )
        if await self.reads_images(key) is False:
            raise ModelCannotReadImagesError(model=key.model)
        return key

    async def reads_images(self, key: ResolvedRoleKey) -> bool | None:
        """None when the catalog does not know the model."""
        provider_type = (await self._connections.get_connection(key.connection_id)).provider_type
        return vision_support(provider_type, key.model)

    async def resolve_tool_calling_language_model(
        self, selection: ProviderSelection | None
    ) -> ResolvedRoleKey:
        key = await self.resolve_language_model(selection)
        provider_type = (await self._connections.get_connection(key.connection_id)).provider_type
        cannot_call_tools = tool_calling_support(provider_type, key.model) is False
        if cannot_call_tools:
            raise ModelCannotCallToolsError(model=key.model)
        return key

    async def _default_or_llm(self, role: ProviderRole, environment_model: str) -> ResolvedRoleKey:
        own_default = await self._optional(role, None)
        if own_default is not None:
            return own_default
        return await self._resolved_with_llm_fallback(
            role, None, await self._required(ProviderRole.LLM, None), environment_model
        )

    async def _required(
        self, role: ProviderRole, explicit_selection: ProviderSelection | None
    ) -> ResolvedRoleKey:
        resolved = await self._optional(role, explicit_selection)
        if resolved is None:
            raise MissingProviderRoleError(role=role)
        return resolved

    async def _optional(
        self, role: ProviderRole, explicit_selection: ProviderSelection | None
    ) -> ResolvedRoleKey | None:
        selection = (
            explicit_selection or (await self._connections.default_selection(role)).selection
        )
        if selection is None:
            return None
        resolved = await self._connections.validate_selection(role, selection)
        verification = await self._connections.verify_selection(role, selection)
        if verification is not None and verification.status is ModelVerificationStatus.UNVERIFIED:
            logger.warning(
                "provider_model_unverified",
                role=role.value,
                connection_id=selection.connection_id,
                model=selection.model,
                reason=verification.reason,
            )
        return resolved

    async def _resolved_rerank(
        self, explicit_selection: ProviderSelection | None
    ) -> ResolvedRoleKey | None:
        if explicit_selection is not None:
            return await self._optional(ProviderRole.RERANK, explicit_selection)
        try:
            return await self._optional(ProviderRole.RERANK, None)
        except BROKEN_DEFAULT_ERRORS as error:
            logger.warning("default_reranker_unusable", reason=str(error))
            return None

    async def _resolved_with_llm_fallback(
        self,
        role: ProviderRole,
        explicit_selection: ProviderSelection | None,
        llm: ResolvedRoleKey,
        environment_model: str,
    ) -> ResolvedRoleKey:
        """The role's own model, else its environment model on the LLM connection, else the LLM."""
        resolved = await self._optional(role, explicit_selection)
        if resolved is not None:
            return resolved
        llm_default = await self._connections.default_selection(ProviderRole.LLM)
        llm_uses_environment_default = (
            llm_default.source == "environment"
            and llm_default.selection is not None
            and llm_default.selection.connection_id == llm.connection_id
        )
        if environment_model and llm_uses_environment_default:
            model_on_llm_connection = ProviderSelection(
                connection_id=llm.connection_id, model=environment_model
            )
            resolved_on_llm_connection = await self._connections.validate_selection(
                role, model_on_llm_connection
            )
            return replace(resolved_on_llm_connection, via_fallback=True)
        return replace(llm, via_fallback=True)

    async def _resolved_with_decision_fallback(
        self,
        role: ProviderRole,
        explicit_selection: ProviderSelection | None,
        decision: ResolvedRoleKey | None,
    ) -> ResolvedRoleKey | None:
        """The role's own model, else the decision model, so a stage runs on the judge's model."""
        try:
            resolved = await self._optional(role, explicit_selection)
        except BROKEN_DEFAULT_ERRORS as error:
            # A broken stage default must not stop every run; a picked model still fails loudly.
            if explicit_selection is not None:
                raise
            logger.warning("default_stage_decision_model_unusable", role=role, reason=str(error))
            resolved = None
        if resolved is not None:
            return resolved
        return replace(decision, via_fallback=True) if decision is not None else None

    async def _provenance(self, key: ResolvedProvidersKey) -> tuple[ProviderProvenance, ...]:
        role_keys: list[tuple[ProviderRole, ResolvedRoleKey]] = [
            (ProviderRole.LLM, key.llm),
            (ProviderRole.JUDGE_LLM, key.judge_llm),
            (ProviderRole.ENRICHMENT_LLM, key.enrichment_llm),
            (ProviderRole.EMBEDDING, key.embedding),
        ]
        if key.rerank is not None:
            role_keys.append((ProviderRole.RERANK, key.rerank))
        if key.decision is not None:
            role_keys.append((ProviderRole.DECISION, key.decision))
        if key.routing_decision is not None:
            role_keys.append((ProviderRole.ROUTING_DECISION, key.routing_decision))
        if key.rerank_decision is not None:
            role_keys.append((ProviderRole.RERANK_DECISION, key.rerank_decision))
        return tuple([await self._role_provenance(role, role_key) for role, role_key in role_keys])

    async def _role_provenance(
        self, role: ProviderRole, role_key: ResolvedRoleKey
    ) -> ProviderProvenance:
        connection = await self._connections.get_connection(role_key.connection_id)
        return ProviderProvenance(
            role=role.value,
            connection_id=role_key.connection_id,
            provider_type=connection.provider_type.value,
            model=role_key.model,
            via_fallback=role_key.via_fallback,
        )
