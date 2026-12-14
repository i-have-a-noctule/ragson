import posixpath
import re
import shutil
from collections.abc import Mapping, Sequence
from datetime import UTC, datetime
from pathlib import Path

from ragson_sdk.authoring.errors import BundleOutputExistsError
from ragson_sdk.authoring.folder_layouts import ROOT_FOLDER_PATH
from ragson_sdk.authoring.schemas import (
    AssetBundle,
    AssetEntry,
    AssetFolder,
    BundleComposerName,
    ComposedLogEntry,
)
from ragson_sdk.knowledge.assets import metadata_path_of, parse_path_of

GENERATOR_ACTOR_PREFIX = "process:ragson-sdk"
INDEX_FILE_NAME = "index.md"
LOG_FILE_NAME = "log.md"
LOG_TITLE = "Change log"
RELATED_HEADING = "## Related"
FRONTMATTER_FENCE = "---"
CONCEPT_STATUS = "stable"
FILE_ENCODING = "utf-8"
UNIX_NEWLINE = "\n"
FIRST_SOURCE_ID = "src-1"
YAML_UNSAFE_CHARACTERS = re.compile(r"[\x00-\x08\x0a-\x1f\x7f-\x9f]")
LINK_TEXT_SPECIAL_CHARACTERS = re.compile(r"[\\\[\]]")


def yaml_scalar(text: str) -> str:
    printable = YAML_UNSAFE_CHARACTERS.sub(" ", text)
    escaped = printable.replace("\\", "\\\\").replace('"', '\\"')
    return f'"{escaped}"'


def iso_utc(moment: datetime) -> str:
    return moment.astimezone(UTC).replace(microsecond=0).strftime("%Y-%m-%dT%H:%M:%SZ")


def generator_actor(composer: BundleComposerName) -> str:
    return f"{GENERATOR_ACTOR_PREFIX}/{composer.value}"


def flow_list(items: Sequence[str]) -> str:
    return f"[{', '.join(items)}]"


def log_file(log: Sequence[ComposedLogEntry]) -> str:
    sections = [
        f"## {entry.day.isoformat()}\n\n" + UNIX_NEWLINE.join(f"- {line}" for line in entry.lines)
        for entry in log
    ]
    return "\n\n".join([f"# {LOG_TITLE}", *sections]) + "\n"


def link_text(title: str) -> str:
    return LINK_TEXT_SPECIAL_CHARACTERS.sub(r"\\\g<0>", title)


def _link_from(directory: str, target_path: str) -> str:
    return posixpath.relpath(target_path, directory or posixpath.curdir)


def metadata_file(
    entry: AssetEntry,
    *,
    titles: Mapping[str, str],
    generated_at: datetime,
    composer: BundleComposerName,
) -> str:
    file_name = posixpath.basename(entry.path)
    source = (
        f"{{id: {FIRST_SOURCE_ID}, resource: {yaml_scalar(file_name)}, "
        f"title: {yaml_scalar(entry.source_file_name)}}}"
    )
    frontmatter = [
        FRONTMATTER_FENCE,
        f"type: {entry.concept_type.value}",
        f"title: {yaml_scalar(entry.title)}",
        f"description: {yaml_scalar(entry.description)}",
        f"tags: {flow_list([yaml_scalar(tag) for tag in entry.tags])}",
        f"status: {CONCEPT_STATUS}",
        f"resource: {yaml_scalar(file_name)}",
        f"sources: {flow_list([source])}",
        f"generated: {{by: {generator_actor(composer)}, at: {iso_utc(generated_at)}}}",
        FRONTMATTER_FENCE,
    ]
    directory = posixpath.dirname(entry.path)
    related_lines = [
        f"- [{link_text(titles[related_path])}]"
        f"({_link_from(directory, metadata_path_of(related_path))})"
        for related_path in entry.related
        if related_path in titles and related_path != entry.path
    ]
    body_sections = [entry.summary.strip()] if entry.summary and entry.summary.strip() else []
    if related_lines:
        body_sections.append(f"{RELATED_HEADING}\n\n{UNIX_NEWLINE.join(related_lines)}")
    return "\n\n".join([UNIX_NEWLINE.join(frontmatter), *body_sections]) + UNIX_NEWLINE


def _child_directories(directory: str, directories: Sequence[str]) -> list[str]:
    return [
        candidate
        for candidate in directories
        if candidate and posixpath.dirname(candidate) == directory
    ]


def _index_line(title: str, link: str, description: str) -> str:
    line = f"- [{link_text(title)}]({link})"
    return f"{line} - {description}" if description else line


def _index_lines(
    directory: str,
    entries: Sequence[AssetEntry],
    folders_by_directory: Mapping[str, AssetFolder],
) -> list[str]:
    file_lines = [
        _index_line(
            entry.title, _link_from(directory, metadata_path_of(entry.path)), entry.description
        )
        for entry in sorted(entries, key=lambda entry: entry.path)
        if posixpath.dirname(entry.path) == directory
    ]
    folder_lines = [
        _index_line(
            folders_by_directory[child].title,
            _link_from(directory, posixpath.join(child, INDEX_FILE_NAME)),
            folders_by_directory[child].intro,
        )
        for child in _child_directories(directory, sorted(folders_by_directory))
    ]
    return [*file_lines, *folder_lines]


def folder_index_file(
    folder: AssetFolder,
    entries: Sequence[AssetEntry],
    folders_by_directory: Mapping[str, AssetFolder],
) -> str:
    lines = _index_lines(folder.directory, entries, folders_by_directory)
    sections = [f"# {folder.title}", folder.intro.strip(), UNIX_NEWLINE.join(lines)]
    return "\n\n".join(section for section in sections if section) + "\n"


def root_index_file(bundle: AssetBundle, folders_by_directory: Mapping[str, AssetFolder]) -> str:
    stored_root = folders_by_directory[ROOT_FOLDER_PATH]
    root_folder = stored_root.model_copy(
        update={"title": bundle.title, "intro": bundle.description or stored_root.intro}
    )
    frontmatter = f'{FRONTMATTER_FENCE}\nokf_version: "{bundle.okf_version}"\n{FRONTMATTER_FENCE}'
    return f"{frontmatter}\n\n{folder_index_file(root_folder, bundle.assets, folders_by_directory)}"


def _ancestor_directories(asset_path: str) -> list[str]:
    directories: list[str] = []
    directory = posixpath.dirname(asset_path)
    while directory:
        directories.append(directory)
        directory = posixpath.dirname(directory)
    return directories


def bundle_folders(bundle: AssetBundle) -> dict[str, AssetFolder]:
    """Every folder of the bundle, the root and any folder the organiser did not name included."""
    folders_by_directory = {folder.directory: folder for folder in bundle.folders}
    directories = {
        directory for entry in bundle.assets for directory in _ancestor_directories(entry.path)
    }
    for directory in sorted(directories | {ROOT_FOLDER_PATH}):
        if directory not in folders_by_directory:
            folders_by_directory[directory] = AssetFolder(
                directory=directory, title=posixpath.basename(directory) or bundle.title
            )
    return folders_by_directory


def write_text_file(root: Path, relative_path: str, content: str) -> None:
    destination = root / relative_path
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(content, encoding=FILE_ENCODING, newline=UNIX_NEWLINE)


def _copy_original(root: Path, asset_path: str, original: Path) -> None:
    destination = root / asset_path
    destination.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(original, destination)


def write_asset_bundle(
    bundle: AssetBundle,
    root: Path,
    *,
    originals: Mapping[str, Path],
    parses: Mapping[str, str],
    generated_at: datetime,
    composer: BundleComposerName,
) -> tuple[str, ...]:
    """Write the bundle and return the relative path of every file but the parses."""
    if root.exists():
        raise BundleOutputExistsError(root=str(root))
    root.mkdir(parents=True)
    folders_by_directory = bundle_folders(bundle)
    titles = {entry.path: entry.title for entry in bundle.assets}
    text_files: dict[str, str] = {
        metadata_path_of(entry.path): metadata_file(
            entry, titles=titles, generated_at=generated_at, composer=composer
        )
        for entry in bundle.assets
    }
    for directory, folder in folders_by_directory.items():
        text_files[posixpath.join(directory, INDEX_FILE_NAME)] = (
            root_index_file(bundle, folders_by_directory)
            if directory == ROOT_FOLDER_PATH
            else folder_index_file(folder, bundle.assets, folders_by_directory)
        )
    text_files[LOG_FILE_NAME] = log_file(bundle.log)
    for entry in bundle.assets:
        _copy_original(root, entry.path, originals[entry.path])
    for relative_path, content in text_files.items():
        write_text_file(root, relative_path, content)
    for asset_path, parse in parses.items():
        write_text_file(root, parse_path_of(asset_path), parse)
    return tuple(sorted([*text_files, *(entry.path for entry in bundle.assets)]))
