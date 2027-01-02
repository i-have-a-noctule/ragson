"""The cause that the console shows for a failed provider call.

Catches:
- a plan limit or an ended sign-in that reads as a rejected key or a short rate limit, so the
  console names the wrong fix
"""

import pytest

from ragson_sdk.core.errors import RagSdkError
from ragson_sdk.language_models.errors import (
    LanguageModelPlanLimitError,
    LanguageModelSignInExpiredError,
)
from ragson_server.application.providers.connection_failures import failure_cause_of
from ragson_server.application.providers.errors import LiveModelListingError
from ragson_server.infrastructure.connections.schemas import ConnectionFailureCause

CAUSES = [
    (LanguageModelPlanLimitError("limit"), ConnectionFailureCause.PLAN_LIMIT_REACHED),
    (LanguageModelSignInExpiredError("ended"), ConnectionFailureCause.SIGN_IN_EXPIRED),
]


@pytest.mark.parametrize(("error", "cause"), CAUSES)
def test_a_paused_account_has_its_own_cause(error: RagSdkError, cause: ConnectionFailureCause):
    assert failure_cause_of(error) is cause


@pytest.mark.parametrize(("error", "cause"), CAUSES)
def test_a_failed_model_list_keeps_the_cause_of_the_provider(
    error: RagSdkError, cause: ConnectionFailureCause
):
    listing_error = LiveModelListingError("no list")
    listing_error.__cause__ = error

    assert failure_cause_of(listing_error) is cause
