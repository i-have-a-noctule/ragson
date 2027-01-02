from typing import Self

from pydantic import Field, model_validator

from ragson_sdk.core.schemas import MAXIMUM_QUESTION_CHARACTERS, FrozenModel
from ragson_server.infrastructure.app_database.schemas import (
    MAXIMUM_CASE_ID_LENGTH,
    MAXIMUM_CATEGORY_LENGTH,
    MAXIMUM_TESTSET_CASES,
    MAXIMUM_TESTSET_DESCRIPTION_LENGTH,
    MAXIMUM_TESTSET_NAME_LENGTH,
    TESTSET_ID_KEYS,
)


class TestsetFileCase(FrozenModel):
    case_id: str | None = Field(default=None, min_length=1, max_length=MAXIMUM_CASE_ID_LENGTH)
    question: str = Field(min_length=1, max_length=MAXIMUM_QUESTION_CHARACTERS)
    expected_answer: str = Field(min_length=1)
    category: str | None = Field(default=None, min_length=1, max_length=MAXIMUM_CATEGORY_LENGTH)
    expected_source_paths: tuple[str, ...] = ()
    source_page: int | None = Field(default=None, ge=1)


class TestsetFile(FrozenModel):
    testset_id: str | None = Field(default=None, min_length=1, validation_alias=TESTSET_ID_KEYS)
    name: str = Field(min_length=1, max_length=MAXIMUM_TESTSET_NAME_LENGTH)
    description: str = Field(default="", max_length=MAXIMUM_TESTSET_DESCRIPTION_LENGTH)
    knowledge_base_ids: tuple[str, ...] = ()
    cases: tuple[TestsetFileCase, ...] = Field(default=(), max_length=MAXIMUM_TESTSET_CASES)

    @model_validator(mode="after")
    def _declared_case_ids_are_unique(self) -> Self:
        declared_case_ids = [case.case_id for case in self.cases if case.case_id is not None]
        has_duplicate_case_ids = len(declared_case_ids) != len(set(declared_case_ids))
        if has_duplicate_case_ids:
            raise ValueError("case ids must be unique within a testset file")
        return self
