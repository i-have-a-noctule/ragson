import os
from importlib.metadata import version
from typing import TextIO

SIGNAL_VIOLET = "\033[38;2;182;171;255m"
PAPER_WHITE = "\033[38;2;255;255;255m"
SILVER = "\033[38;2;207;207;211m"
SMOKE = "\033[38;2;141;141;150m"
RESET = "\033[0m"
TAGLINE = "Compare RAG pipelines on one test set."
PACKAGE_VERSION = version("ragson-agent")
COMPONENT_NAME = "MCP server"
FACTS_FIRST_ROW = 1
FACTS_GAP = "    "
RAGSON_HAT = """\
     ▗▄▟█████▄▄
    ▗███████████▄
    ▛▀▜██████████▖
▟█▀█████▙▄▄▛▀▜███▌
▝▘   ▝▀▜██████▄▄█▚▄▄
         ▀▀▀███████▀"""


def uses_color(stream: TextIO) -> bool:
    return stream.isatty() and "NO_COLOR" not in os.environ


def startup_banner(*, color: bool) -> str:
    def paint(text: str, tone: str) -> str:
        return f"{tone}{text}{RESET}" if color else text

    facts = [
        f"{paint('ragson', PAPER_WHITE)}  {paint(f'v{PACKAGE_VERSION}', SMOKE)}",
        paint(TAGLINE, SILVER),
        "",
        paint(COMPONENT_NAME, SMOKE),
    ]
    hat_rows = RAGSON_HAT.splitlines()
    hat_width = max(len(row) for row in hat_rows)
    rows = [paint(row, SIGNAL_VIOLET) for row in hat_rows]
    for row_index, fact in enumerate(facts, start=FACTS_FIRST_ROW):
        if fact:
            padding = " " * (hat_width - len(hat_rows[row_index]))
            rows[row_index] += f"{padding}{FACTS_GAP}{fact}"
    return "\n" + "\n".join(rows) + "\n\n"


def write_startup_banner(stream: TextIO) -> None:
    stream.write(startup_banner(color=uses_color(stream)))
    stream.flush()
