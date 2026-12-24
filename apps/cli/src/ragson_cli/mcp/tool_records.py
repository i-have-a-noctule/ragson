from collections.abc import Iterator, Mapping, Sequence
from typing import Final, TypeGuard, get_args

from pydantic import JsonValue

from ragson_cli.mcp.schemas.jobs import JobKind
from ragson_cli.mcp.schemas.tool_activity import ActivityRecordKind, RecordReference

ID_FIELDS: Final[dict[str, ActivityRecordKind]] = {
    "knowledge_base_id": "knowledge_base",
    "testset_id": "testset",
    "experiment_id": "experiment",
    "with_experiment_id": "experiment",
    "evaluator_id": "evaluator",
    "generation_id": "testset_generation",
}
ID_LIST_FIELDS: Final[dict[str, ActivityRecordKind]] = {"evaluator_ids": "evaluator"}
# create_experiment names its records inside `experiment`, the entity graph tools inside `index`.
NESTED_FIELDS: Final = ("experiment", "index")
DELETED_KINDS: Final[dict[str, ActivityRecordKind]] = {
    "knowledge_bases": "knowledge_base",
    "indexes": "index",
    "testsets": "testset",
    "experiments": "experiment",
    "evaluators": "evaluator",
}
JOB_KINDS: Final[dict[str, ActivityRecordKind]] = {
    "experiment": "experiment",
    "testset_generation": "testset_generation",
}
JOB_REPORT_KINDS: Final = frozenset(get_args(JobKind))
# The server refuses a report that names more.
MAXIMUM_REPORTED_RECORDS: Final = 20


def records_of(
    arguments: Mapping[str, JsonValue] | None, structured_content: Mapping[str, JsonValue] | None
) -> tuple[RecordReference, ...]:
    """The records a tool call names: its arguments first, then its result. Never the values."""
    arguments = arguments or {}
    structured_content = structured_content or {}
    references = [
        *_id_references(arguments),
        *_nested_references(arguments),
        *_deleted_references(arguments),
        *_id_references(structured_content),
        *_job_references(structured_content),
    ]
    return tuple(dict.fromkeys(references))[:MAXIMUM_REPORTED_RECORDS]


def is_running_job(structured_content: Mapping[str, JsonValue] | None) -> bool:
    """True for a result that reports a job still at work: an agent then checks it again."""
    if structured_content is None:
        return False
    return (
        structured_content.get("kind") in JOB_REPORT_KINDS
        and structured_content.get("is_finished") is False
    )


def job_records_of(
    *, kind: str, job_id: str, knowledge_base_id: str | None, testset_id: str | None
) -> tuple[RecordReference, ...]:
    """The records of a job report: the job itself when it is a record, and what it belongs to."""
    return records_of(
        None,
        {
            "kind": kind,
            "job_id": job_id,
            "knowledge_base_id": knowledge_base_id,
            "testset_id": testset_id,
        },
    )


def _id_references(fields: Mapping[str, JsonValue]) -> Iterator[RecordReference]:
    for field_name, kind in ID_FIELDS.items():
        record_id = fields.get(field_name)
        if _is_record_id(record_id):
            yield RecordReference(kind=kind, record_id=record_id)
    for field_name, kind in ID_LIST_FIELDS.items():
        record_ids = fields.get(field_name)
        if isinstance(record_ids, list):
            yield from _references_of(kind, record_ids)


def _nested_references(arguments: Mapping[str, JsonValue]) -> Iterator[RecordReference]:
    for field_name in NESTED_FIELDS:
        nested = arguments.get(field_name)
        if isinstance(nested, dict):
            yield from _id_references(nested)


def _deleted_references(arguments: Mapping[str, JsonValue]) -> Iterator[RecordReference]:
    kind = DELETED_KINDS.get(str(arguments.get("kind")))
    record_ids = arguments.get("ids")
    if kind is not None and isinstance(record_ids, list):
        yield from _references_of(kind, record_ids)


def _job_references(structured_content: Mapping[str, JsonValue]) -> Iterator[RecordReference]:
    kind = JOB_KINDS.get(str(structured_content.get("kind")))
    job_id = structured_content.get("job_id")
    if kind is not None and _is_record_id(job_id):
        yield RecordReference(kind=kind, record_id=job_id)


def _references_of(
    kind: ActivityRecordKind, record_ids: Sequence[JsonValue]
) -> Iterator[RecordReference]:
    for record_id in record_ids:
        if _is_record_id(record_id):
            yield RecordReference(kind=kind, record_id=record_id)


def _is_record_id(candidate: object) -> TypeGuard[str]:
    return isinstance(candidate, str) and candidate != ""
