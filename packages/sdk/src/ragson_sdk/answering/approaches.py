from collections.abc import Mapping
from types import MappingProxyType

from ragson_sdk.answering.contract import ANSWER_CONTRACT
from ragson_sdk.answering.schemas import AnswerApproach, AnswerApproachName, BuiltInApproach

QUOTE_FIRST_TEXT = """Before you answer, find the sentences in the evidence that answer the \
question. Copy each one word for word, with its citation. Then write the answer from those \
sentences only. If no sentence answers the question, do not copy anything."""

REASON_FIRST_TEXT = """Before you answer, decide for each piece of evidence if it applies to the \
question, and if two pieces disagree, which one is current and trusted. Do not write this \
reasoning. Write only the answer."""

BUILT_IN_APPROACHES: tuple[BuiltInApproach, ...] = (
    BuiltInApproach(
        approach_id=AnswerApproachName.DIRECT,
        name="Direct",
        description="No extra step: the answer prompt as it always was.",
        text="",
    ),
    BuiltInApproach(
        approach_id=AnswerApproachName.QUOTE_FIRST,
        name="Quote first",
        description="Copies the supporting sentences word for word, then answers from them.",
        text=QUOTE_FIRST_TEXT,
    ),
    BuiltInApproach(
        approach_id=AnswerApproachName.REASON_FIRST,
        name="Reason first",
        description="Decides which evidence applies and which is current, then answers.",
        text=REASON_FIRST_TEXT,
    ),
)
BUILT_IN_APPROACHES_BY_ID: Mapping[str, BuiltInApproach] = MappingProxyType(
    {approach.approach_id.value: approach for approach in BUILT_IN_APPROACHES}
)
DIRECT_APPROACH: AnswerApproach = BUILT_IN_APPROACHES_BY_ID[AnswerApproachName.DIRECT].as_approach()


def instruction_with_approach(role_line: str, approach_text: str, mechanics: str) -> str:
    """An answer instruction: who answers, how (the approach), the fixed mechanics, the rules."""
    parts = (role_line, approach_text.strip(), mechanics, ANSWER_CONTRACT)
    return "\n".join(part for part in parts if part)
