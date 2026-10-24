import re

from rag_server.infrastructure.catalogs.schemas import ProviderType, ProviderTypeSpec

# Direct providers name versions with dashes (claude-opus-5-5); OpenRouter uses dots (5.5).
DASH_BETWEEN_DIGITS = re.compile(r"(?<=\d)-(?=\d)")
VERCEL_TO_OPENROUTER_CREATOR = {
    "alibaba": "qwen",
    "meta": "meta-llama",
    "mistral": "mistralai",
    "spacexai": "x-ai",
    "voyage": "voyageai",
    "zai": "z-ai",
}


def openrouter_model_ids(spec: ProviderTypeSpec, model: str) -> tuple[str, ...]:
    if spec.provider_type is ProviderType.OPENROUTER:
        return (model,)
    if spec.provider_type is ProviderType.VERCEL_AI_GATEWAY:
        creator, separator, creator_model = model.partition("/")
        if not separator:
            return (model,)
        openrouter_creator = VERCEL_TO_OPENROUTER_CREATOR.get(creator, creator)
        return tuple(dict.fromkeys((model, f"{openrouter_creator}/{creator_model}")))
    if spec.openrouter_creator is None:
        return ()
    bare_model = model.split("/", 1)[-1]
    dotted_model = DASH_BETWEEN_DIGITS.sub(".", bare_model)
    candidates = (
        f"{spec.openrouter_creator}/{bare_model}",
        f"{spec.openrouter_creator}/{dotted_model}",
    )
    return tuple(dict.fromkeys(candidates))
