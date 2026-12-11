import os
import sys
from typing import TextIO

SIGNAL_VIOLET = "\033[38;2;182;171;255m"
RESET = "\033[0m"
TAGLINE = "Compare RAG pipelines on one test set."
RAGSON_LOGO = """\
     ▄▄████▄▄
    ▐████████▌
   ▀▀▀▀▀▀▀▀▀▀▀▀
┬─┐┌─┐┌─┐┌─┐┌─┐┌┐┌
├┬┘├─┤│ ┬└─┐│ ││││
┴└─┴ ┴└─┘└─┘└─┘┘└┘"""


def uses_color(stream: TextIO) -> bool:
    return stream.isatty() and "NO_COLOR" not in os.environ


def startup_banner(*, color: bool) -> str:
    logo = f"{SIGNAL_VIOLET}{RAGSON_LOGO}{RESET}" if color else RAGSON_LOGO
    return f"\n{logo}\n{TAGLINE}\n\n"


def write_startup_banner(stream: TextIO) -> None:
    stream.write(startup_banner(color=uses_color(stream)))
    stream.flush()


if __name__ == "__main__":
    write_startup_banner(sys.stdout)
