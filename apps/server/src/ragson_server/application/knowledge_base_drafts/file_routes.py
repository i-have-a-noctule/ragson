from ragson_sdk.conversion.formats import EXTENSION_FORMATS, format_family_of
from ragson_sdk.conversion.schemas import DocumentFormat, FormatFamily
from ragson_sdk.tables.schemas import TabularStrategy
from ragson_server.application.knowledge_base_drafts.schemas import (
    FileHandling,
    FileRoute,
    FileRouteName,
)


def route_of(document_format: DocumentFormat) -> FileRouteName:
    # Images convert to nothing (ImageNoticeConverter), so they are a route of their own.
    if document_format is DocumentFormat.IMAGE:
        return FileRouteName.IMAGES
    if format_family_of(document_format) is FormatFamily.TABULAR:
        return FileRouteName.TABLES
    return FileRouteName.DOCUMENTS


def file_handling(default_tabular_strategy: TabularStrategy) -> FileHandling:
    return FileHandling(
        routes=tuple(
            FileRoute(
                name=route,
                extensions=tuple(
                    sorted(
                        extension
                        for extension, document_format in EXTENSION_FORMATS.items()
                        if route_of(document_format) is route
                    )
                ),
            )
            for route in FileRouteName
        ),
        tabular_strategies=tuple(TabularStrategy),
        default_tabular_strategy=default_tabular_strategy,
    )
