from typing import Self

from pydantic import Field, model_validator

from ragson_sdk.core.schemas import MAXIMUM_QUESTION_CHARACTERS, FrozenModel
from ragson_server.infrastructure.app_database.schemas import (
    MAXIMUM_CATEGORY_LENGTH,
    MAXIMUM_TESTSET_CASES,
    MAXIMUM_TESTSET_DESCRIPTION_LENGTH,
    MAXIMUM_TESTSET_NAME_LENGTH,
)

NON_CLEARABLE_CASE_FIELDS = frozenset({"question", "expected_answer", "expected_source_paths"})


class TestsetCaseDraft(FrozenModel):
    question: str = Field(min_length=1, max_length=MAXIMUM_QUESTION_CHARACTERS)
    expected_answer: str = Field(min_length=1)
    category: str | None = Field(default=None, min_length=1, max_length=MAXIMUM_CATEGORY_LENGTH)
    expected_source_paths: tuple[str, ...] = ()
    source_page: int | None = Field(default=None, ge=1)


class TestsetCasePatch(FrozenModel):
    question: str | None = Field(default=None, min_length=1, max_length=MAXIMUM_QUESTION_CHARACTERS)
    expected_answer: str | None = Field(default=None, min_length=1)
    category: str | None = Field(default=None, min_length=1, max_length=MAXIMUM_CATEGORY_LENGTH)
    expected_source_paths: tuple[str, ...] | None = None
    source_page: int | None = Field(default=None, ge=1)

    @model_validator(mode="after")
    def _only_optional_fields_can_be_cleared(self) -> Self:
        cleared_field_names = {
            field_name
            for field_name, field_value in self.model_dump(exclude_unset=True).items()
            if field_value is None
        }
        clears_a_required_field = bool(cleared_field_names & NON_CLEARABLE_CASE_FIELDS)
        if clears_a_required_field:
            raise ValueError("only category and source_page can be cleared with null")
        return self


class TestsetDraft(FrozenModel):
    name: str = Field(min_length=1, max_length=MAXIMUM_TESTSET_NAME_LENGTH)
    description: str = Field(default="", max_length=MAXIMUM_TESTSET_DESCRIPTION_LENGTH)
    knowledge_base_ids: tuple[str, ...] = ()
    cases: tuple[TestsetCaseDraft, ...] = Field(default=(), max_length=MAXIMUM_TESTSET_CASES)


class TestsetPatch(FrozenModel):
    name: str | None = Field(default=None, min_length=1, max_length=MAXIMUM_TESTSET_NAME_LENGTH)
    description: str | None = Field(default=None, max_length=MAXIMUM_TESTSET_DESCRIPTION_LENGTH)


class KnowledgeBaseAssignment(FrozenModel):
    knowledge_base_ids: tuple[str, ...]
