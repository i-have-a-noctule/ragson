import importlib
import os
import threading
from types import ModuleType

from ragson_sdk.integrations.litellm.errors import ModelGatewayCallbacksRegisteredError
from ragson_sdk.integrations.litellm.schemas import LiteLLMRuntimeConfig

LITELLM_MODULE_NAME = "litellm"
LOCAL_MODEL_COST_MAP_VARIABLE = "LITELLM_LOCAL_MODEL_COST_MAP"
LOCAL_ANTHROPIC_BETA_HEADERS_VARIABLE = "LITELLM_LOCAL_ANTHROPIC_BETA_HEADERS"
# litellm turns max_retries=0 of an embedding call into this default, so only the variable works.
INNER_RETRIES_VARIABLE = "DEFAULT_MAX_RETRIES"
NO_INNER_RETRIES = "0"
PROXY_BYPASS_VARIABLES = ("NO_PROXY", "no_proxy")
PROXY_BYPASS_SEPARATOR = ","
SUPPRESS_DEBUG_INFO_ATTRIBUTE = "suppress_debug_info"


class _RuntimeState:
    configured = False
    lock = threading.Lock()


def _ensure_no_callbacks(litellm: ModuleType) -> None:
    has_registered_callbacks = bool(
        litellm.callbacks or litellm.success_callback or litellm.failure_callback
    )
    if has_registered_callbacks:
        raise ModelGatewayCallbacksRegisteredError


def _prepare_environment(config: LiteLLMRuntimeConfig) -> None:
    os.environ.setdefault(LOCAL_MODEL_COST_MAP_VARIABLE, str(config.use_local_model_cost_map))
    os.environ.setdefault(
        LOCAL_ANTHROPIC_BETA_HEADERS_VARIABLE, str(config.use_local_anthropic_beta_headers)
    )
    os.environ[INNER_RETRIES_VARIABLE] = NO_INNER_RETRIES
    for variable in PROXY_BYPASS_VARIABLES:
        existing_entries = [
            entry for entry in os.environ.get(variable, "").split(PROXY_BYPASS_SEPARATOR) if entry
        ]
        merged_entries = dict.fromkeys([*existing_entries, *config.proxy_bypass_hosts])
        os.environ[variable] = PROXY_BYPASS_SEPARATOR.join(merged_entries)


def configure_litellm_runtime(config: LiteLLMRuntimeConfig) -> None:
    with _RuntimeState.lock:
        if _RuntimeState.configured:
            return
        # litellm reads its flags and proxy variables at import time, so the environment is
        # prepared before the first import.
        _prepare_environment(config)
        litellm = importlib.import_module(LITELLM_MODULE_NAME)
        setattr(litellm, SUPPRESS_DEBUG_INFO_ATTRIBUTE, True)
        _ensure_no_callbacks(litellm)
        _RuntimeState.configured = True


def get_litellm() -> ModuleType:
    configure_litellm_runtime(LiteLLMRuntimeConfig())
    return importlib.import_module(LITELLM_MODULE_NAME)


async def close_litellm_clients() -> None:
    """Closes the HTTP clients that LiteLLM keeps for its async calls, once per process."""
    if _RuntimeState.configured:
        await get_litellm().close_litellm_async_clients()
