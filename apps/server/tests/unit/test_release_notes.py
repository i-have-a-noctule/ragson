"""The written notes of a release take the place of the list that release-please generates.

Catches:
- a version that keeps the long generated list, or loses its heading
- written notes that also delete the notes of an older version
"""

import subprocess
import sys
from pathlib import Path

SCRIPT = Path(__file__).parents[4] / "scripts" / "release_notes.py"
HEADING = "## [0.2.0](https://example.com/compare/v0.1.0...v0.2.0) (2026-12-25)"


def replace_notes(text: str, tmp_path: Path) -> subprocess.CompletedProcess[str]:
    notes = tmp_path / "0.2.0.md"
    notes.write_text("### Highlights\n\n- Short\n", encoding="utf-8")
    return subprocess.run(
        [sys.executable, str(SCRIPT), "0.2.0", str(notes)],
        input=text,
        capture_output=True,
        text=True,
        check=False,
    )


def test_a_changelog_keeps_the_older_versions(tmp_path: Path) -> None:
    older = "## 0.1.0 (2026-01-01)\n\n* old\n"

    assert replace_notes(f"# Changelog\n\n{HEADING}\n\n* one\n\n{older}", tmp_path).stdout == (
        f"# Changelog\n\n{HEADING}\n\n### Highlights\n\n- Short\n\n{older}"
    )


def test_a_version_without_a_section_fails(tmp_path: Path) -> None:
    result = replace_notes("# Changelog\n", tmp_path)

    assert (result.returncode, "found 0" in result.stderr) == (1, True)
