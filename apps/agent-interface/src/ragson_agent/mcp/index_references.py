from typing import NamedTuple

from ragson_agent.mcp.errors import InvalidIndexReferenceError

# The record id the server reports for an index in a batch delete.
DELETE_ID_FORM = "<embedding_model>#<index_id>@<vector_store_connection_id>"
BUILD_JOB_ID_FORM = "<index_id>@<vector_store_connection_id>"
MODEL_SEPARATOR = "#"
STORE_SEPARATOR = "@"


class IndexReference(NamedTuple):
    index_id: str
    embedding_model: str
    vector_store_connection_id: str


class IndexBuildReference(NamedTuple):
    index_id: str
    vector_store_connection_id: str


def index_delete_id(reference: IndexReference) -> str:
    return (
        f"{reference.embedding_model}{MODEL_SEPARATOR}{reference.index_id}"
        f"{STORE_SEPARATOR}{reference.vector_store_connection_id}"
    )


def index_reference_of(delete_id: str) -> IndexReference:
    embedding_model, _, located_index = delete_id.partition(MODEL_SEPARATOR)
    index_id, _, vector_store_connection_id = located_index.rpartition(STORE_SEPARATOR)
    if not (embedding_model and index_id and vector_store_connection_id):
        raise InvalidIndexReferenceError(reference=delete_id, expected_form=DELETE_ID_FORM)
    return IndexReference(index_id, embedding_model, vector_store_connection_id)


def index_build_job_id(reference: IndexBuildReference) -> str:
    return f"{reference.index_id}{STORE_SEPARATOR}{reference.vector_store_connection_id}"


def index_build_reference_of(job_id: str) -> IndexBuildReference:
    index_id, _, vector_store_connection_id = job_id.rpartition(STORE_SEPARATOR)
    if not (index_id and vector_store_connection_id):
        raise InvalidIndexReferenceError(reference=job_id, expected_form=BUILD_JOB_ID_FORM)
    return IndexBuildReference(index_id, vector_store_connection_id)
