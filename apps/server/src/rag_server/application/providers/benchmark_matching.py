import re

from rag_server.infrastructure.catalogs.schemas import ProviderType, ProviderTypeSpec

# Direct providers name versions with dashes (claude-opus-5-5); OpenRouter uses dots (5.5).
DASH_BETWEEN_DIGITS = re.compile(r"(?<=\d)-(?=\d)")


def openrouter_model_ids(spec: ProviderTypeSpec, model: str) -> tuple[str, ...]:
    if spec.provider_type is ProviderType.OPENROUTER:
        return (model,)
    if spec.openrouter_creator is None:
        return ()
    bare_model = model.split("/", 1)[-1]
    dotted_model = DASH_BETWEEN_DIGITS.sub(".", bare_model)
    candidates = (
        f"{spec.openrouter_creator}/{bare_model}",
        f"{spec.openrouter_creator}/{dotted_model}",
    )
    return tuple(dict.fromkeys(candidates))
