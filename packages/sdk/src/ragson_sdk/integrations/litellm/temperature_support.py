from ragson_sdk.integrations.litellm.runtime import get_litellm

PROBE_TEMPERATURE = 0.1


def accepts_temperature(routed_model: str) -> bool:
    """Asks LiteLLM's own parameter mapping, so the answer matches what a call would do.

    Reasoning models (OpenAI o-series and GPT-5, Claude Opus 5) refuse any temperature but 1.
    A model LiteLLM does not know is assumed to accept one.
    """
    litellm = get_litellm()
    try:
        model, provider, _, _ = litellm.get_llm_provider(routed_model)
        litellm.utils.get_optional_params(
            model=model,
            custom_llm_provider=provider,
            temperature=PROBE_TEMPERATURE,
            drop_params=False,
        )
    except litellm.UnsupportedParamsError:
        return False
    except litellm.BadRequestError:
        return True
    return True
