import re
from collections.abc import Mapping
from urllib.parse import urlsplit

from pydantic import JsonValue, TypeAdapter, ValidationError

from ragson_sdk.core.schemas import JsonObject, ModelPrice
from ragson_server.infrastructure.catalogs.infrastructure_catalog import INFRASTRUCTURE_CATALOG
from ragson_server.infrastructure.catalogs.provider_catalog import PROVIDER_CATALOG
from ragson_server.infrastructure.catalogs.schemas import (
    InfrastructureType,
    ProviderCapability,
    ProviderCredentials,
    ProviderType,
    ProviderTypeSpec,
)
from ragson_server.infrastructure.connections.environment_connections import (
    discover_environment_connections,
)
from ragson_server.infrastructure.connections.errors import (
    InvalidConnectionConfigurationError,
    MissingApiKeyError,
)
from ragson_server.infrastructure.connections.schemas import (
    ConnectionSource,
    CredentialFieldKind,
    DiscoveredConnection,
)
from ragson_server.logging_config import get_logger

ALLOWED_API_BASE_SCHEMES = frozenset({"http", "https"})
SERVICE_ACCOUNT_CREDENTIALS_TYPE = "service_account"
VERTEX_CREDENTIALS_FIELD = "vertex_credentials"
API_KEY_FIELD = "api_key"
API_BASE_FIELD = "api_base"
PLACEHOLDER_API_KEY = "not-needed"
AWS_PROFILE_VARIABLE = "AWS_PROFILE"
GOOGLE_APPLICATION_CREDENTIALS_VARIABLE = "GOOGLE_APPLICATION_CREDENTIALS"
AWS_PROFILE_SETTING = "aws_profile_name"
VERTEX_CREDENTIALS_PATH_SETTING = "vertex_credentials_path"
MODEL_IDS_FIELD_BY_CAPABILITY = {
    ProviderCapability.LLM: "models",
    ProviderCapability.DECISION: "models",
    ProviderCapability.EMBEDDING: "embedding_models",
    ProviderCapability.RERANK: "rerank_models",
}
MODEL_ID_SEPARATORS = re.compile(r"[,\n]")
MODEL_ID_JOINER = ", "
MODEL_PRICES_FIELD = "model_prices"
UNKNOWN_PRICE = "-"
PRICE_PATTERN = r"(?:\d+(?:\.\d+)?|-)"
MODEL_PRICE_LINE = re.compile(
    rf"^(?P<model>.+?)\s*:\s*(?P<prices>{PRICE_PATTERN}(?:\s*/\s*{PRICE_PATTERN}){{1,3}})$"
)
TOKENS_PER_MILLION = 1_000_000
MALFORMED_PRICE_ENTRY_MESSAGE = (
    "model_prices entry {entry_number} must read "
    "'model-id: input / output / cache read / cache write', in USD per million tokens. "
    "The cache prices are optional, and - marks an unknown price"
)

logger = get_logger(__name__)

service_account_adapter = TypeAdapter(dict[str, JsonValue])
AWS_ACCESS_KEY_ID_FIELD = "aws_access_key_id"
SERVICE_ACCOUNT_PRIVATE_KEY_FIELD = "private_key"


def validate_api_base(api_base: str) -> str:
    parsed_url = urlsplit(api_base)
    is_supported_url = (
        parsed_url.scheme in ALLOWED_API_BASE_SCHEMES
        and bool(parsed_url.netloc)
        and parsed_url.username is None
        and parsed_url.password is None
    )
    if not is_supported_url:
        raise InvalidConnectionConfigurationError(
            "api_base must be an http(s) URL with a host and without embedded credentials"
        )
    return api_base


def parse_service_account_credentials(raw_credentials: str) -> JsonObject:
    try:
        service_account = service_account_adapter.validate_json(raw_credentials)
    except ValidationError:
        raise InvalidConnectionConfigurationError(
            "vertex_credentials must be a service-account JSON document"
        ) from None
    is_service_account = service_account.get("type") == SERVICE_ACCOUNT_CREDENTIALS_TYPE
    if not is_service_account:
        raise InvalidConnectionConfigurationError(
            "vertex_credentials must be a service-account JSON document (type == 'service_account')"
        )
    return service_account


def parse_model_ids(raw_model_ids: str) -> tuple[str, ...]:
    model_ids = (model_id.strip() for model_id in MODEL_ID_SEPARATORS.split(raw_model_ids))
    return tuple(dict.fromkeys(model_id for model_id in model_ids if model_id))


def normalized_model_ids(raw_model_ids: str) -> str:
    return MODEL_ID_JOINER.join(parse_model_ids(raw_model_ids))


def _price_entries(raw_model_prices: str) -> list[str]:
    entries = (entry.strip() for entry in MODEL_ID_SEPARATORS.split(raw_model_prices))
    return [entry for entry in entries if entry]


def _rate_per_token(raw_price: str) -> float | None:
    price = raw_price.strip()
    return None if price == UNKNOWN_PRICE else float(price) / TOKENS_PER_MILLION


def parse_model_prices(raw_model_prices: str) -> dict[str, ModelPrice]:
    """Entries 'model-id: input / output / cache read / cache write', in USD per million tokens."""
    prices: dict[str, ModelPrice] = {}
    for entry_number, entry in enumerate(_price_entries(raw_model_prices), start=1):
        price_match = MODEL_PRICE_LINE.match(entry)
        if price_match is None:
            raise InvalidConnectionConfigurationError(
                MALFORMED_PRICE_ENTRY_MESSAGE.format(entry_number=entry_number)
            )
        rates = [_rate_per_token(price) for price in price_match["prices"].split("/")]
        input_rate, output_rate, cache_read_rate, cache_write_rate = (*rates, None, None)[:4]
        prices[price_match["model"]] = ModelPrice(
            input_cost_per_token=input_rate,
            output_cost_per_token=output_rate,
            cache_read_cost_per_token=cache_read_rate,
            cache_write_cost_per_token=cache_write_rate,
        )
    return prices


def normalized_model_prices(raw_model_prices: str) -> str:
    parse_model_prices(raw_model_prices)
    return "\n".join(_price_entries(raw_model_prices))


def configured_model_price(settings: Mapping[str, str], model: str) -> ModelPrice | None:
    """An unreadable value (from an environment variable, never validated) prices nothing."""
    try:
        return parse_model_prices(settings.get(MODEL_PRICES_FIELD, "")).get(model)
    except InvalidConnectionConfigurationError as error:
        logger.warning("model_prices_unreadable", error=str(error))
        return None


def configured_model_ids(
    settings: Mapping[str, str], capability: ProviderCapability
) -> tuple[str, ...]:
    field_name = MODEL_IDS_FIELD_BY_CAPABILITY.get(capability)
    return parse_model_ids(settings.get(field_name, "")) if field_name else ()


def credential_field_arguments(
    spec: ProviderTypeSpec, credentials: ProviderCredentials
) -> JsonObject:
    arguments: JsonObject = {}
    for field_spec in spec.credential_fields:
        field_value = (
            credentials.secret(field_spec.name)
            if field_spec.is_secret
            else credentials.connection.settings.get(field_spec.name)
        )
        is_ragson_only_field = field_spec.kind in (
            CredentialFieldKind.MODEL_LIST,
            CredentialFieldKind.MODEL_PRICES,
        )
        if not field_value or is_ragson_only_field:
            continue
        if field_spec.kind is CredentialFieldKind.URL:
            field_value = validate_api_base(field_value)
        if field_spec.kind is CredentialFieldKind.JSON_SECRET:
            arguments[field_spec.name] = parse_service_account_credentials(field_value)
            continue
        arguments[field_spec.name] = field_value
    return arguments


def environment_only_arguments(credentials: ProviderCredentials) -> JsonObject:
    connection = credentials.connection
    if connection.source is not ConnectionSource.ENVIRONMENT:
        return {}
    settings = connection.settings
    uses_aws_profile = (
        connection.provider_type is ProviderType.BEDROCK
        and AWS_PROFILE_SETTING in settings
        and credentials.secret(AWS_ACCESS_KEY_ID_FIELD) is None
    )
    if uses_aws_profile:
        return {AWS_PROFILE_SETTING: settings[AWS_PROFILE_SETTING]}
    uses_vertex_credentials_file = (
        connection.provider_type is ProviderType.VERTEX_AI
        and VERTEX_CREDENTIALS_PATH_SETTING in settings
    )
    if uses_vertex_credentials_file:
        return {VERTEX_CREDENTIALS_FIELD: settings[VERTEX_CREDENTIALS_PATH_SETTING]}
    return {}


def ensure_api_key(
    spec: ProviderTypeSpec, credentials: ProviderCredentials, arguments: JsonObject
) -> None:
    api_key_spec = spec.credential_field(API_KEY_FIELD)
    if api_key_spec is None or API_KEY_FIELD in arguments:
        return
    if spec.provider_type is ProviderType.OPENAI_COMPATIBLE:
        arguments[API_KEY_FIELD] = PLACEHOLDER_API_KEY
        return
    if api_key_spec.required:
        raise MissingApiKeyError(
            connection_id=credentials.connection.connection_id, field_name=API_KEY_FIELD
        )


def secret_values_for_redaction(credentials: ProviderCredentials) -> tuple[str, ...]:
    secret_values = [secret.get_secret_value() for secret in credentials.secret_values.values()]
    raw_vertex_credentials = credentials.secret(VERTEX_CREDENTIALS_FIELD)
    if raw_vertex_credentials:
        service_account = parse_service_account_credentials(raw_vertex_credentials)
        private_key = service_account.get(SERVICE_ACCOUNT_PRIVATE_KEY_FIELD)
        if isinstance(private_key, str):
            secret_values.append(private_key)
    return tuple(secret_values)


def environment_only_settings(
    provider_type: ProviderType, environment: Mapping[str, str]
) -> dict[str, str]:
    if provider_type is ProviderType.BEDROCK and AWS_PROFILE_VARIABLE in environment:
        return {AWS_PROFILE_SETTING: environment[AWS_PROFILE_VARIABLE]}
    has_vertex_credentials_file = (
        provider_type is ProviderType.VERTEX_AI
        and GOOGLE_APPLICATION_CREDENTIALS_VARIABLE in environment
    )
    if has_vertex_credentials_file:
        return {
            VERTEX_CREDENTIALS_PATH_SETTING: environment[GOOGLE_APPLICATION_CREDENTIALS_VARIABLE]
        }
    return {}


def discover_provider_environment_connections(
    environment: Mapping[str, str],
) -> tuple[DiscoveredConnection, ...]:
    discoverable_catalog = {
        provider_type.value: spec
        for provider_type, spec in PROVIDER_CATALOG.items()
        if provider_type is not ProviderType.LOCAL
    }
    return tuple(
        connection.model_copy(
            update={
                "settings": {
                    **connection.settings,
                    **environment_only_settings(
                        ProviderType(connection.connection_type), environment
                    ),
                }
            }
        )
        for connection in discover_environment_connections(
            catalog=discoverable_catalog, environment=environment
        )
    )


def _with_aws_profile(
    connection: DiscoveredConnection, environment: Mapping[str, str]
) -> DiscoveredConnection:
    profile_name = environment.get(AWS_PROFILE_VARIABLE)
    uses_aws = connection.connection_type == InfrastructureType.S3_VECTORS.value
    if not (uses_aws and profile_name):
        return connection
    return connection.model_copy(
        update={"settings": {**connection.settings, AWS_PROFILE_SETTING: profile_name}}
    )


def discover_infrastructure_environment_connections(
    environment: Mapping[str, str],
) -> tuple[DiscoveredConnection, ...]:
    return tuple(
        _with_aws_profile(connection, environment)
        for connection in discover_environment_connections(
            catalog={
                infrastructure_type.value: spec
                for infrastructure_type, spec in INFRASTRUCTURE_CATALOG.items()
            },
            environment=environment,
        )
    )
