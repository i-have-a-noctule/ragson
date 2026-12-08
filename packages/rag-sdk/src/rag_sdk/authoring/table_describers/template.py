from typing import override

from rag_sdk.authoring.schemas import TableDescriberName, TableDescription, TableDescriptionRequest
from rag_sdk.authoring.table_describers.base import TableDescriber
from rag_sdk.tables.profile_text import table_profile_text


class TemplateTableDescriber(TableDescriber):
    name = TableDescriberName.TEMPLATE

    @override
    def _describe(self, request: TableDescriptionRequest) -> TableDescription:
        return TableDescription(text=table_profile_text(request.profile))
