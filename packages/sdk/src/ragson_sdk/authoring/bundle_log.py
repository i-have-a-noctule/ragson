from ragson_sdk.authoring.schemas import (
    BundleComposerName,
    BundleLayout,
    ComposedLogEntry,
    CompositionRequest,
)

FILE_NOUN = "file"


def count_phrase(count: int, noun: str) -> str:
    return f"{count} {noun}" if count == 1 else f"{count} {noun}s"


def bundle_log(
    request: CompositionRequest, *, composer: BundleComposerName, layout: BundleLayout
) -> tuple[ComposedLogEntry, ...]:
    files_without_text = [
        f"{file.file_name}: kept without a text preview, so no index reads it"
        for file in request.files
        if not file.has_text
    ]
    lines = (
        f"Organised by {composer} from {count_phrase(len(request.files), FILE_NOUN)} "
        f"(layout: {layout}). Every file is kept as uploaded.",
        *files_without_text,
    )
    today = request.generated_at.date()
    same_day = next((entry for entry in request.previous_log if entry.day == today), None)
    earlier_entries = tuple(entry for entry in request.previous_log if entry.day != today)
    todays_entry = ComposedLogEntry(
        day=today, lines=(*lines, *(same_day.lines if same_day else ()))
    )
    return tuple(
        sorted((todays_entry, *earlier_entries), key=lambda entry: entry.day, reverse=True)
    )
