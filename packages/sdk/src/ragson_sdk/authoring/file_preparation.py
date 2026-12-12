from collections.abc import Iterable

from ragson_sdk.authoring.schemas import FileForComposition
from ragson_sdk.conversion.schemas import ConversionResult, ConversionStatus


def file_for_composition(conversion: ConversionResult) -> FileForComposition:
    has_text = conversion.status is ConversionStatus.CONVERTED and bool(conversion.markdown.strip())
    return FileForComposition(
        file_name=conversion.document.file_name,
        document=conversion.document,
        title=conversion.title,
        text=conversion.markdown if has_text else "",
        has_text=has_text,
    )


def files_for_composition(
    conversions: Iterable[ConversionResult],
) -> tuple[FileForComposition, ...]:
    return tuple(file_for_composition(conversion) for conversion in conversions)
