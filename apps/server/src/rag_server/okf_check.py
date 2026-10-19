"""Validate the OKF knowledge bases with both linters and summarize.

Console command (see ``[project.scripts]`` in pyproject.toml):

    uv run okf-check
"""

import shutil
import subprocess
import sys
from pathlib import Path

BUNDLES_ROOT = Path("./data/knowledge_bases")
REQUIRED_TOOLS = ("okf-schema", "okflint")
OKFLINT_MINIMUM_PYTHON_VERSION = (3, 12)
EXIT_CODE_ALL_VALID = 0
EXIT_CODE_VALIDATION_FAILED = 1
EXIT_CODE_MISSING_TOOLS = 2


def schema_checks() -> list[tuple[str, list[str]]]:
    # Deliberately without --strict: warnings (e.g. an expired stale_after) are
    # reported but must not fail the gate; schema errors still do.
    return [
        (
            f"okf-schema (esquema frontmatter): {bundle.name}",
            ["okf-schema", "validate", "--path", str(bundle)],
        )
        for bundle in sorted(BUNDLES_ROOT.iterdir())
        if bundle.is_dir()
    ]


def main() -> int:
    missing_tools = [tool for tool in REQUIRED_TOOLS if shutil.which(tool) is None]
    if missing_tools:
        print(f"faltan las dependencias de desarrollo: {', '.join(missing_tools)}")
        print("ejecuta: uv sync")
        okflint_needs_newer_python = (
            "okflint" in missing_tools and sys.version_info < OKFLINT_MINIMUM_PYTHON_VERSION
        )
        if okflint_needs_newer_python:
            print(
                "nota: okflint solo publica ruedas para Python >= 3.12 y este proyecto "
                "soporta 3.11; actualiza el intérprete o instálalo aparte con "
                "`uv tool install okflint`."
            )
        return EXIT_CODE_MISSING_TOOLS

    checks = [
        ("okflint (convenciones, manifiesto okf-base.yaml)", ["okflint", "validate"]),
        *schema_checks(),
    ]

    failed_check_titles: list[str] = []
    for title, command in checks:
        print(f"\n=== {title} ===")
        completed = subprocess.run(command, check=False)
        if completed.returncode != 0:
            failed_check_titles.append(title)

    print("\n=== resumen ===")
    for title, _command in checks:
        verdict = "FALLO" if title in failed_check_titles else "ok"
        print(f"[{verdict}] {title}")
    if failed_check_titles:
        print(f"\n{len(failed_check_titles)} validador(es) con errores")
        return EXIT_CODE_VALIDATION_FAILED
    print("\ntodas las bases de conocimiento cumplen OKF")
    return EXIT_CODE_ALL_VALID


if __name__ == "__main__":
    sys.exit(main())
