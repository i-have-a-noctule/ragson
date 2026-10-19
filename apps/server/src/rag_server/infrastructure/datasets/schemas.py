from typing import Self

from pydantic import Field, model_validator

from rag_sdk.core.schemas import FrozenModel
from rag_server.infrastructure.app_database.schemas import (
    MAXIMUM_CASE_ID_LENGTH,
    MAXIMUM_CATEGORY_LENGTH,
    MAXIMUM_DATASET_CASES,
    MAXIMUM_DATASET_DESCRIPTION_LENGTH,
    MAXIMUM_DATASET_NAME_LENGTH,
)


class DatasetFileCase(FrozenModel):
    case_id: str | None = Field(default=None, min_length=1, max_length=MAXIMUM_CASE_ID_LENGTH)
    question: str = Field(min_length=1)
    expected_answer: str = Field(min_length=1)
    category: str | None = Field(default=None, min_length=1, max_length=MAXIMUM_CATEGORY_LENGTH)
    expected_source_paths: tuple[str, ...] = ()


class DatasetFile(FrozenModel):
    dataset_id: str | None = Field(default=None, min_length=1)
    name: str = Field(min_length=1, max_length=MAXIMUM_DATASET_NAME_LENGTH)
    description: str = Field(default="", max_length=MAXIMUM_DATASET_DESCRIPTION_LENGTH)
    knowledge_base_ids: tuple[str, ...] = ()
    cases: tuple[DatasetFileCase, ...] = Field(default=(), max_length=MAXIMUM_DATASET_CASES)

    @model_validator(mode="after")
    def _declared_case_ids_are_unique(self) -> Self:
        declared_case_ids = [case.case_id for case in self.cases if case.case_id is not None]
        has_duplicate_case_ids = len(declared_case_ids) != len(set(declared_case_ids))
        if has_duplicate_case_ids:
            raise ValueError("case ids must be unique within a dataset file")
        return self
