from ragson_sdk.core.schemas import FrozenModel, JsonObject

CONCEPT_PATH_DESCRIPTION = "Bundle-relative concept path, e.g. concepts/hybrid.md"
CONCEPT_PATH_PARAMETERS_SCHEMA: JsonObject = {
    "type": "object",
    "properties": {"concept_path": {"type": "string", "description": CONCEPT_PATH_DESCRIPTION}},
    "required": ["concept_path"],
}


class ConceptToolArguments(FrozenModel):
    concept_path: str


def concept_not_found(concept_path: str) -> str:
    return f"concept not found: {concept_path}"
