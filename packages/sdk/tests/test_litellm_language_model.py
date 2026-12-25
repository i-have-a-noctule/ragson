from types import SimpleNamespace

import pytest

from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.core.schemas import ModelPrice
from ragson_sdk.integrations.litellm.language_model import LiteLLMLanguageModel
from ragson_sdk.integrations.litellm.runtime import get_litellm
from ragson_sdk.integrations.litellm.schemas import LiteLLMCallArguments
from ragson_sdk.language_models.schemas import ChatMessage, CompletionRequest

ROUTED_MODEL = "openai/gpt-4.1"
UNMAPPED_MODEL = "anthropic/glm-5.3-flash"
LITELLM_COST = 0.0
GLM_FLASH_PRICE = ModelPrice(input_cost_per_token=1.5e-7, output_cost_per_token=5e-7)


class RecordingCompletion:
    def __init__(self) -> None:
        self.calls: list[dict[str, object]] = []

    async def __call__(self, **arguments: object) -> SimpleNamespace:
        self.calls.append(arguments)
        message = SimpleNamespace(content="Paris", tool_calls=None)
        return SimpleNamespace(
            choices=[SimpleNamespace(message=message, finish_reason="stop")],
            usage=SimpleNamespace(
                prompt_tokens=1000,
                completion_tokens=200,
                prompt_tokens_details=SimpleNamespace(cached_tokens=600, cache_write_tokens=100),
            ),
            _hidden_params={"response_cost": LITELLM_COST},
        )


@pytest.fixture
def recording_completion(monkeypatch: pytest.MonkeyPatch) -> RecordingCompletion:
    completion = RecordingCompletion()
    monkeypatch.setattr(get_litellm(), "acompletion", completion)
    return completion


def language_model(
    *,
    accepts_temperature: bool = True,
    routed_model: str = ROUTED_MODEL,
    connection_price: ModelPrice | None = None,
) -> LiteLLMLanguageModel:
    return LiteLLMLanguageModel(
        call_arguments=LiteLLMCallArguments(
            model=routed_model, keyword_arguments={}, secret_values=()
        ),
        display_model_name=routed_model,
        call_attempts=CallAttempts(default=lambda: 1),
        accepts_temperature=accepts_temperature,
        connection_price=connection_price,
    )


def request(temperature: float | None) -> CompletionRequest:
    return CompletionRequest(
        messages=(ChatMessage.user("Capital of France?"),), temperature=temperature
    )


async def test_the_request_temperature_reaches_litellm(recording_completion: RecordingCompletion):
    await language_model().complete(request(0.1))

    assert recording_completion.calls[0]["temperature"] == 0.1


async def test_no_temperature_is_sent_when_the_request_has_none(
    recording_completion: RecordingCompletion,
):
    await language_model().complete(request(None))

    assert "temperature" not in recording_completion.calls[0]


async def test_a_model_that_refuses_a_temperature_gets_none(
    recording_completion: RecordingCompletion,
):
    await language_model(accepts_temperature=False).complete(request(0.1))

    assert "temperature" not in recording_completion.calls[0]


async def test_an_unpriced_model_is_priced_from_the_connection(
    recording_completion: RecordingCompletion,
):
    completion = await language_model(
        routed_model=UNMAPPED_MODEL, connection_price=GLM_FLASH_PRICE
    ).complete(request(None))

    assert completion.usage.cost_usd == pytest.approx(0.00025)


async def test_an_unpriced_model_without_a_connection_price_has_no_cost(
    recording_completion: RecordingCompletion,
):
    completion = await language_model(routed_model=UNMAPPED_MODEL).complete(request(None))

    assert completion.usage.cost_usd is None


@pytest.mark.parametrize(
    ("price", "expected_cost"),
    [
        (GLM_FLASH_PRICE, 1000 * 1.5e-7 + 200 * 5e-7),
        (
            GLM_FLASH_PRICE.model_copy(
                update={"cache_read_cost_per_token": 3e-8, "cache_write_cost_per_token": 2e-7}
            ),
            300 * 1.5e-7 + 600 * 3e-8 + 100 * 2e-7 + 200 * 5e-7,
        ),
    ],
)
async def test_the_typed_price_wins_over_litellm_and_prices_the_cache(
    monkeypatch: pytest.MonkeyPatch,
    recording_completion: RecordingCompletion,
    price: ModelPrice,
    expected_cost: float,
):
    monkeypatch.setitem(get_litellm().model_cost, UNMAPPED_MODEL, {})

    completion = await language_model(routed_model=UNMAPPED_MODEL, connection_price=price).complete(
        request(None)
    )

    assert completion.usage.cost_usd == pytest.approx(expected_cost)


async def test_a_typed_price_without_a_needed_rate_gives_an_unknown_cost(
    recording_completion: RecordingCompletion,
):
    completion = await language_model(
        routed_model=UNMAPPED_MODEL, connection_price=ModelPrice(output_cost_per_token=5e-7)
    ).complete(request(None))

    assert completion.usage.cost_usd is None
