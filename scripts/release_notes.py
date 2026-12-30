"""Replaces the generated notes of one version with written notes.

Reads a changelog from the standard input and writes it to the standard output:

    python scripts/release_notes.py 0.2.0 .github/release-notes/0.2.0.md < CHANGELOG.md
"""

import re
import sys
from pathlib import Path


def with_written_notes(text: str, version: str, notes: str) -> str:
    section = re.compile(
        rf"^(## \[?{re.escape(version)}\]?[ (][^\n]*\n).*?(?=^## |\Z)",
        re.MULTILINE | re.DOTALL,
    )
    result, replaced = section.subn(lambda match: f"{match[1]}\n{notes.strip()}\n\n", text)
    if replaced != 1:
        raise SystemExit(f"Expected one section for version {version}, found {replaced}.")
    return result


if __name__ == "__main__":
    _, version, notes_path = sys.argv
    text = sys.stdin.read()
    notes = Path(notes_path).read_text(encoding="utf-8")
    sys.stdout.write(with_written_notes(text, version, notes))
