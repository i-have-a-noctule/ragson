from ragson_sdk.authoring.schemas import AgentFileProposal, AgentFolderProposal
from ragson_sdk.core.schemas import FrozenModel


class FolderPlanOutput(FrozenModel):
    folders: tuple[AgentFolderProposal, ...]


class FileCatalogueOutput(FrozenModel):
    files: tuple[AgentFileProposal, ...]
