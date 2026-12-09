import pytest

from ragson_agent.errors import InboxPathError, MissingInboxError
from ragson_agent.inbox import Inbox


@pytest.fixture
def inbox(tmp_path):
    directory = tmp_path / "inbox"
    (directory / "policies").mkdir(parents=True)
    (directory / "policies" / "refunds.md").write_text("refunds")
    (tmp_path / "secret.txt").write_text("secret")
    (directory / "escape.txt").symlink_to(tmp_path / "secret.txt")
    return Inbox(directory=directory)


def test_a_file_inside_the_inbox_resolves(inbox):
    assert inbox.resolve("policies/refunds.md").read_text() == "refunds"


@pytest.mark.parametrize(
    "requested_path", ["/etc/passwd", "../secret.txt", "policies/../../secret.txt", "escape.txt"]
)
def test_a_path_that_leaves_the_inbox_is_refused(inbox, requested_path):
    with pytest.raises(InboxPathError):
        inbox.resolve(requested_path)


def test_the_listing_skips_links_that_leave_the_inbox(inbox):
    assert [file.path for file in inbox.list_files()] == ["policies/refunds.md"]


def test_a_missing_inbox_is_a_clear_error(tmp_path):
    with pytest.raises(MissingInboxError):
        Inbox(directory=tmp_path / "absent").list_files()


def test_a_bundle_folder_lists_every_file_and_refuses_an_escape(inbox):
    assert [path.name for path in inbox.files_under("policies")] == ["refunds.md"]
    with pytest.raises(InboxPathError):
        inbox.files_under("../")
    with pytest.raises(InboxPathError):
        inbox.files_under("missing")
