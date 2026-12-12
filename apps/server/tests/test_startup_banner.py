from pathlib import Path

from rag_server.startup_banner import (
    PACKAGE_VERSION,
    RAGSON_HAT,
    SIGNAL_VIOLET,
    TAGLINE,
    startup_banner,
)

AGENT_BANNER_MODULE = (
    Path(__file__).parents[2] / "agent-interface/src/ragson_agent/startup_banner.py"
)


def test_plain_banner_holds_the_hat_the_name_and_the_tagline_without_color() -> None:
    banner = startup_banner(color=False)

    assert all(row in banner for row in RAGSON_HAT.splitlines())
    assert f"ragson  v{PACKAGE_VERSION}" in banner
    assert TAGLINE in banner
    assert "\033[" not in banner


def test_facts_start_in_one_column_beside_the_hat() -> None:
    rows = startup_banner(color=False).splitlines()
    name_row = next(row for row in rows if "ragson  v" in row)
    tagline_row = next(row for row in rows if TAGLINE in row)

    assert name_row.index("ragson") == tagline_row.index(TAGLINE)
    assert name_row.index("ragson") > max(len(row) for row in RAGSON_HAT.splitlines())


def test_colored_banner_paints_the_hat_violet() -> None:
    first_hat_row = RAGSON_HAT.splitlines()[0]

    assert f"{SIGNAL_VIOLET}{first_hat_row}" in startup_banner(color=True)


def test_mcp_server_banner_draws_the_same_hat() -> None:
    assert f'RAGSON_HAT = """\\\n{RAGSON_HAT}"""' in AGENT_BANNER_MODULE.read_text()
