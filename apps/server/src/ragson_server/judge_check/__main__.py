"""Measure how often the answer judge agrees with the labelled golden set.

It calls the configured decision model (the paid JEV judge) once per golden case:

    make check-judge ARGS="--minimum-accuracy 0.9"
"""

import argparse
import asyncio
import sys
from collections.abc import Sequence

from ragson_sdk.core.errors import ProviderAuthenticationError
from ragson_sdk.integrations.litellm.runtime import close_litellm_clients
from ragson_server.application.providers.errors import ProviderError
from ragson_server.composition import get_connection_store, get_default_answer_judge
from ragson_server.infrastructure.connections.errors import ConnectionManagementError
from ragson_server.judge_check.check import (
    DEFAULT_MINIMUM_ACCURACY,
    EXIT_CODE_NO_JUDGE,
    golden_cases,
    run_check,
)

NO_JUDGE_MESSAGE = (
    "no decision model is configured: set DECISION_CONNECTION_ID or pick a decision "
    "default on the Models screen\n"
)


async def _check_judge(minimum_accuracy: float) -> int:
    try:
        await get_connection_store().prepare()
        judge = await get_default_answer_judge()
        if judge is None:
            sys.stderr.write(NO_JUDGE_MESSAGE)
            return EXIT_CODE_NO_JUDGE
        return await run_check(
            judge, golden_cases(), minimum_accuracy=minimum_accuracy, output=sys.stdout
        )
    except (ProviderError, ConnectionManagementError, ProviderAuthenticationError) as error:
        sys.stderr.write(f"the decision model cannot be used: {error}\n")
        return EXIT_CODE_NO_JUDGE
    finally:
        await close_litellm_clients()


def main(arguments: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="ragson_server.judge_check")
    parser.add_argument(
        "--minimum-accuracy",
        type=float,
        default=DEFAULT_MINIMUM_ACCURACY,
        help="Fail when a criterion agrees with the labels less often than this fraction.",
    )
    options = parser.parse_args(arguments)
    return asyncio.run(_check_judge(options.minimum_accuracy))


if __name__ == "__main__":
    raise SystemExit(main())
