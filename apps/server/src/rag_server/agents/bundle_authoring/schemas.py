from rag_sdk.authoring.schemas import AgentFileProposal, AgentFolderProposal
from rag_sdk.core.schemas import FrozenModel


class FolderPlanOutput(FrozenModel):
    folders: tuple[AgentFolderProposal, ...]


class FileCatalogueOutput(FrozenModel):
    files: tuple[AgentFileProposal, ...]
