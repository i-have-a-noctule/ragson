from rag_sdk.authoring.schemas import AgentConceptProposal, AgentFolderProposal
from rag_sdk.core.schemas import FrozenModel


class FolderPlanOutput(FrozenModel):
    folders: tuple[AgentFolderProposal, ...]


class ConceptCatalogueOutput(FrozenModel):
    concepts: tuple[AgentConceptProposal, ...]
