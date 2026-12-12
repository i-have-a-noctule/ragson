from ragson_sdk.authoring.asset_writer import INDEX_FILE_NAME, LOG_FILE_NAME
from ragson_sdk.authoring.schemas import LEGACY_OKF_VERSION, ConceptType

REQUIRED_FIELDS = "[type, title]"
OPTIONAL_FIELDS = "[description, tags, status, resource, sources, generated]"
STATUS_VALUES = "[draft, stable, deprecated]"


def _type_entry(concept_type: ConceptType) -> str:
    return (
        f"    {concept_type.value}:\n"
        f"      required: {REQUIRED_FIELDS}\n"
        f"      optional: {OPTIONAL_FIELDS}\n"
        f"      status_values: {STATUS_VALUES}\n"
    )


# okflint 0.5 knows OKF 0.1 and 0.2 only. Its 0.2 rules accept the 0.3 asset bundles we write.
OKFLINT_MANIFEST_VERSION = LEGACY_OKF_VERSION


def okflint_manifest_yaml(bundle_directory_name: str) -> str:
    types = "".join(_type_entry(concept_type) for concept_type in ConceptType)
    return (
        f'okf_version: "{OKFLINT_MANIFEST_VERSION}"\n'
        "\n"
        "base:\n"
        "  name: uploaded knowledge base\n"
        "  roots:\n"
        f"    - path: {bundle_directory_name}\n"
        "  reserved_files:\n"
        f"    index: {INDEX_FILE_NAME}\n"
        f"    log: {LOG_FILE_NAME}\n"
        "\n"
        "profile:\n"
        "  types:\n"
        f"{types}"
        "\n"
        "hygiene:\n"
        "  broken_links: warn\n"
        "  split_candidates: warn\n"
        "  reserved_files: error\n"
        "  unknown_fields: warn\n"
        "  okf_v02_shapes: warn\n"
        "  legacy_forms: off\n"
        "  stale_content: off\n"
    )
