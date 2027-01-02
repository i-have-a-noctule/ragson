"""The `resource` of a metadata file, read without a YAML parse of each file.

Catches:
- a fast read that gives another file than YAML does, so an original counts as a document
- a field in the text of a document that is taken for its metadata
- front matter longer than the first read that loses its field
"""

from pathlib import Path

import frontmatter
import pytest
import yaml
from hypothesis import HealthCheck, example, given, settings
from hypothesis import strategies as st

from ragson_sdk.knowledge.resource_field import read_resource

LINES = st.sampled_from(
    [
        'resource: "refund rules.md"',
        "resource: refund.md",
        "resource: 'refund.md'",
        "resource: refund.md # the original",
        "resource: >-",
        "resource:",
        "resource: 2026-10-15",
        "resource: 1.5",
        "resource: a: b.md",
        'resource: "a\\u0062.md"',
        '"resource": other.md',
        "  continued.md",
        "  resource: nested.md",
        'sources: [{id: one, resource: "nested.md"}]',
        'title: "open',
        "title: 'open",
        'closed"',
        "closed'",
        'title: "It\'s"',
        "title: |",
        "- item",
        "",
        "---",
        "--- ",
        "text about a resource: here.md",
    ]
)


def resource_of_yaml(text: str) -> str | None:
    resource = frontmatter.loads(text).metadata.get("resource")
    return resource if isinstance(resource, str) else None


def yaml_reads(text: str) -> bool:
    try:
        resource_of_yaml(text)
    except (yaml.YAMLError, AttributeError, ValueError):
        return False
    return True


@st.composite
def metadata_files(draw: st.DrawFn) -> str:
    newline = draw(st.sampled_from(["\n", "\r\n"]))
    lines = draw(st.lists(LINES, max_size=7))
    return newline.join(["---", *lines, "---", "The text."])


@settings(
    max_examples=500,
    suppress_health_check=[HealthCheck.function_scoped_fixture, HealthCheck.filter_too_much],
)
@given(text=metadata_files().filter(yaml_reads))
@example(text="---\ntitle: 'open\nresource: refund.md\nclosed'\n---\n")
@example(text="---\nresource: refund.md\n  continued.md\n---\n")
@example(text='---\nresource: refund.md\n"resource": other.md\n---\n')
def test_the_fast_read_finds_what_yaml_finds(tmp_path: Path, text: str):
    file = tmp_path / "refund.md"
    file.write_bytes(text.encode())

    assert read_resource(str(file)) == resource_of_yaml(text)


@pytest.mark.parametrize(
    ("text", "resource"),
    [
        pytest.param(
            f'---\ntitle: "{"long " * 2000}"\nresource: "refund.pdf"\n---\n',
            "refund.pdf",
            id="front matter longer than one read",
        ),
        pytest.param("# Refunds\n\nresource: refund.pdf\n", None, id="no front matter"),
        pytest.param(
            '\n\n---\nresource: "refund.pdf"\n---\n', "refund.pdf", id="empty lines first"
        ),
        pytest.param("", None, id="an empty file"),
    ],
)
def test_the_field_is_read_only_from_the_front_matter(
    tmp_path: Path, text: str, resource: str | None
):
    file = tmp_path / "refund.md"
    file.write_text(text, encoding="utf-8")

    assert read_resource(str(file)) == resource
