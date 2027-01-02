"""The plans that an API key opens: OpenCode Go and Ollama Cloud."""

from abc import abstractmethod
from collections.abc import Mapping
from importlib.metadata import version
from operator import attrgetter
from typing import ClassVar, override

import httpx
from pydantic import ValidationError

from ragson_sdk.core.redaction import redact_secrets
from ragson_sdk.core.schemas import ModelPrice
from ragson_sdk.integrations.litellm.language_model import EXTRA_HEADERS_ARGUMENT
from ragson_sdk.integrations.litellm.schemas import LiteLLMCallArguments, SubscriptionCallRules
from ragson_sdk.language_models.schemas import ToolChoice
from ragson_server.application.providers.adapters.litellm import LiteLLMProviderAdapter
from ragson_server.application.providers.adapters.schemas import (
    LiveListingAccess,
    ModelListingRequest,
    ProviderBuildDependencies,
    ProviderCatalogs,
)
from ragson_server.application.providers.errors import LiveModelListingError
from ragson_server.application.providers.model_options import (
    API_BASE_ARGUMENT,
    EMPTY_LIVE_LISTING_ERROR,
    LIVE_LISTING_TIMEOUT_SECONDS,
    TOKENS_PER_MILLION,
)
from ragson_server.application.providers.schemas import (
    ModelOptionSource,
    ModelVerification,
    ProviderModelOption,
)
from ragson_server.application.providers.verification_outcomes import (
    CAPABILITY_NOUNS,
    VERIFIED,
    not_found,
    unverified,
)
from ragson_server.config import Settings
from ragson_server.infrastructure.catalogs.provider_catalog import (
    OLLAMA_CLOUD_PLAN_NAME,
    OPENCODE_GO_PLAN_NAME,
)
from ragson_server.infrastructure.catalogs.schemas import (
    ProviderCapability,
    ProviderCredentials,
    SubscriptionModel,
)
from ragson_server.infrastructure.connections.credentials import (
    API_KEY_FIELD,
    secret_values_for_redaction,
)
from ragson_server.infrastructure.connections.errors import MissingApiKeyError
from ragson_server.infrastructure.connections.subscription_models import (
    SubscriptionModelsFetcher,
    fetch_ollama_cloud_models,
    fetch_opencode_go_models,
)

USER_AGENT = f"ragson/{version('ragson-server')}"
# The choice that every model of both plans takes.
SAFE_TOOL_CHOICES: tuple[ToolChoice, ...] = ("auto",)


def _catalog_entry(
    credentials: ProviderCredentials, model: str, dependencies: ProviderBuildDependencies
) -> SubscriptionModel | None:
    cache = dependencies.subscription_catalogs.get(credentials.connection.provider_type)
    return None if cache is None else cache.snapshot.models.get(model)


def _per_token(cost_per_million_tokens: float | None) -> float | None:
    return None if cost_per_million_tokens is None else cost_per_million_tokens / TOKENS_PER_MILLION


def _option(listed: SubscriptionModel, source: ModelOptionSource) -> ProviderModelOption:
    is_language_model = listed.capability is ProviderCapability.LLM
    return ProviderModelOption(
        model=listed.model_id,
        capability=listed.capability,
        source=source,
        context_window_tokens=listed.context_window_tokens,
        input_cost_per_million_tokens=listed.input_cost_per_million_tokens,
        output_cost_per_million_tokens=listed.output_cost_per_million_tokens,
        supports_tool_calling=listed.supports_tool_calling if is_language_model else None,
        trains_on_data=listed.trains_on_data,
    )


def _with_catalog_facts(
    listed: SubscriptionModel, known: SubscriptionModel | None
) -> SubscriptionModel:
    if known is None:
        return listed
    return known.model_copy(update=listed.model_dump(exclude_none=True))


class SubscriptionProviderAdapter(LiteLLMProviderAdapter):
    """A fixed address, the facts of the public lists, and the limits of a plan."""

    api_path_by_capability: ClassVar[Mapping[ProviderCapability, str]]
    call_rules: ClassVar[SubscriptionCallRules]
    fetch_models: ClassVar[SubscriptionModelsFetcher]

    @abstractmethod
    def _origin(self, settings: Settings) -> str: ...

    @override
    def _call_arguments(
        self,
        credentials: ProviderCredentials,
        capability: ProviderCapability,
        model: str,
        dependencies: ProviderBuildDependencies,
    ) -> LiteLLMCallArguments:
        arguments = super()._call_arguments(credentials, capability, model, dependencies)
        entry = _catalog_entry(credentials, model, dependencies)
        tool_choices = entry.tool_choices if entry else None
        api_path = self.api_path_by_capability[capability]
        return arguments.model_copy(
            update={
                "keyword_arguments": {
                    **arguments.keyword_arguments,
                    API_BASE_ARGUMENT: f"{self._origin(dependencies.settings)}{api_path}",
                    EXTRA_HEADERS_ARGUMENT: {"User-Agent": USER_AGENT},
                },
                "subscription": self.call_rules.model_copy(
                    update={"tool_choices": tool_choices or SAFE_TOOL_CHOICES}
                ),
            }
        )

    @override
    def _accepts_temperature(
        self,
        credentials: ProviderCredentials,
        call_arguments: LiteLLMCallArguments,
        model: str,
        dependencies: ProviderBuildDependencies,
    ) -> bool:
        """LiteLLM refuses a temperature for some models before the call, so both must agree."""
        entry = _catalog_entry(credentials, model, dependencies)
        plan_accepts_temperature = entry is None or entry.accepts_temperature is not False
        return plan_accepts_temperature and super()._accepts_temperature(
            credentials, call_arguments, model, dependencies
        )

    @override
    def _model_price(
        self,
        credentials: ProviderCredentials,
        model: str,
        dependencies: ProviderBuildDependencies,
    ) -> ModelPrice | None:
        """The list price of the same tokens. The plan itself has no price for a call."""
        entry = _catalog_entry(credentials, model, dependencies)
        if entry is None:
            return None
        return ModelPrice(
            input_cost_per_token=_per_token(entry.input_cost_per_million_tokens),
            output_cost_per_token=_per_token(entry.output_cost_per_million_tokens),
            cache_read_cost_per_token=_per_token(entry.cache_read_cost_per_million_tokens),
            cache_write_cost_per_token=_per_token(entry.cache_write_cost_per_million_tokens),
        )

    @override
    async def listed_options(self, request: ModelListingRequest) -> list[ProviderModelOption]:
        """A live list names the models that this key can use; the catalog adds their facts."""
        known_models = request.catalogs.subscription.models
        listed_models = (
            [
                _with_catalog_facts(listed, known_models.get(listed.model_id))
                for listed in await self._live_models(
                    request.credentials, request.capability, request.access
                )
            ]
            if request.live
            else [
                listed
                for listed in known_models.values()
                if listed.capability is request.capability
            ]
        )
        source: ModelOptionSource = "live" if request.live else "catalog"
        return [
            _option(listed, source) for listed in sorted(listed_models, key=attrgetter("model_id"))
        ]

    @override
    async def fetch_live_model_ids(
        self,
        credentials: ProviderCredentials,
        capability: ProviderCapability,
        access: LiveListingAccess,
    ) -> list[str]:
        """Refuses a wrong key, so Test connection is free and true."""
        listed_models = await self._live_models(credentials, capability, access)
        return sorted(listed.model_id for listed in listed_models)

    async def _live_models(
        self,
        credentials: ProviderCredentials,
        capability: ProviderCapability,
        access: LiveListingAccess,
    ) -> list[SubscriptionModel]:
        api_key = credentials.secret(API_KEY_FIELD)
        if api_key is None:
            raise MissingApiKeyError(
                connection_id=credentials.connection.connection_id, field_name=API_KEY_FIELD
            )
        try:
            listed_models = await self.fetch_models(
                access.http_client,
                origin=self._origin(access.settings),
                api_key=api_key,
                timeout_seconds=LIVE_LISTING_TIMEOUT_SECONDS,
            )
        # A key with a character that no header can hold raises UnicodeEncodeError.
        except (httpx.HTTPError, ValidationError, UnicodeEncodeError) as error:
            reason = redact_secrets(str(error), secret_values_for_redaction(credentials))
            raise LiveModelListingError(f"live model listing failed: {reason}") from None
        models_of_capability = [
            listed for listed in listed_models if listed.capability is capability
        ]
        if not models_of_capability:
            raise LiveModelListingError(EMPTY_LIVE_LISTING_ERROR)
        return models_of_capability

    @override
    def verify_model(
        self, capability: ProviderCapability, model: str, catalogs: ProviderCatalogs
    ) -> ModelVerification:
        known_models = catalogs.subscription.models
        if not known_models:
            return unverified(f"The model list of the {self.call_rules.name} could not be loaded.")
        entry = known_models.get(model)
        if entry is None:
            return not_found(f"The {self.call_rules.name} does not list the model {model}.")
        if entry.capability is not capability:
            return not_found(
                f"The {self.call_rules.name} lists {model}, but not for the "
                f"{CAPABILITY_NOUNS[capability]} role."
            )
        return VERIFIED


class OpenCodeGoProviderAdapter(SubscriptionProviderAdapter):
    api_path_by_capability: ClassVar[Mapping[ProviderCapability, str]] = {
        ProviderCapability.LLM: "/openai/v1",
        ProviderCapability.EMBEDDING: "/openai/v1",
        ProviderCapability.DECISION: "/systemone",
    }
    call_rules = SubscriptionCallRules(
        name=OPENCODE_GO_PLAN_NAME,
        plan_limit_pattern_by_status={
            429: "GoUsageLimitError|BudgetLimitError|usage limit reached",
            403: "EntitlementError|subscription required",
        },
        conversation_header="x-opencode-session",
    )
    fetch_models = staticmethod(fetch_opencode_go_models)

    @override
    def _origin(self, settings: Settings) -> str:
        return settings.opencode_go_api_base


class OllamaCloudProviderAdapter(SubscriptionProviderAdapter):
    api_path_by_capability: ClassVar[Mapping[ProviderCapability, str]] = {
        ProviderCapability.LLM: "/v1",
        ProviderCapability.DECISION: "",
    }
    call_rules = SubscriptionCallRules(
        name=OLLAMA_CLOUD_PLAN_NAME,
        # Each 402 means that no credit is left, so any text matches.
        plan_limit_pattern_by_status={402: "", 403: "suspended"},
        rate_limit_is_plan_limit=True,
    )
    fetch_models = staticmethod(fetch_ollama_cloud_models)

    @override
    def _origin(self, settings: Settings) -> str:
        return settings.ollama_cloud_api_base
