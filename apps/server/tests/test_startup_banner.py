from pathlib import Path

from rag_server.startup_banner import RAGSON_LOGO, SIGNAL_VIOLET, TAGLINE, startup_banner

AGENT_BANNER_MODULE = (
    Path(__file__).parents[2] / "agent-interface/src/ragson_agent/startup_banner.py"
)


def test_plain_banner_holds_the_logo_and_the_tagline_without_color() -> None:
    banner = startup_banner(color=False)

    assert RAGSON_LOGO in banner
    assert TAGLINE in banner
    assert SIGNAL_VIOLET not in banner


def test_colored_banner_paints_the_logo_violet() -> None:
    assert f"{SIGNAL_VIOLET}{RAGSON_LOGO}" in startup_banner(color=True)


def test_mcp_server_banner_draws_the_same_logo() -> None:
    assert f'RAGSON_LOGO = """\\\n{RAGSON_LOGO}"""' in AGENT_BANNER_MODULE.read_text()
