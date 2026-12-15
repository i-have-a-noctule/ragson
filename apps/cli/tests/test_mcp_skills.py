import re

from ragson_cli.mcp.server import SKILLS_DIRECTORY

SKILL_NAMES = {
    "compare-configurations",
    "build-knowledge-base",
    "build-entity-graph",
    "make-testset",
    "read-experiment-result",
}
SKILL_NAME_PATTERN = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")
SKILL_NAME_MAXIMUM_LENGTH = 64


def test_each_skill_is_named_after_its_folder():
    folders = {folder.name for folder in SKILLS_DIRECTORY.iterdir() if folder.is_dir()}

    assert folders == SKILL_NAMES
    for name in folders:
        manifest = (SKILLS_DIRECTORY / name / "SKILL.md").read_text()
        assert f"\nname: {name}\n" in manifest
        assert SKILL_NAME_PATTERN.match(name)
        assert len(name) <= SKILL_NAME_MAXIMUM_LENGTH


async def test_the_skills_replace_the_prompt_and_the_status_resource(mcp_client, legacy_client):
    async with mcp_client as client:
        extensions = client.server_capabilities.extensions
        prompts = await client.list_prompts()
    async with legacy_client as client:
        resources = await client.list_resources()
        manifest = await client.read_resource("skill://compare-configurations/SKILL.md")

    assert "io.modelcontextprotocol/skills" in extensions
    assert prompts == []
    assert {str(resource.uri) for resource in resources} >= {
        f"skill://{name}/SKILL.md" for name in SKILL_NAMES
    }
    assert "create_experiment" in manifest[0].text
