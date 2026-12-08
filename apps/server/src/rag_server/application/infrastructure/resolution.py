from rag_sdk.strategies.schemas import StrategyRequirement
from rag_server.application.connections.schemas import ConnectionKey
from rag_server.application.infrastructure.errors import MissingInfrastructureConnectionError
from rag_server.application.infrastructure.schemas import ResolvedInfrastructureKey
from rag_server.application.infrastructure.service import InfrastructureConnectionService
from rag_server.application.strategies.schemas import REQUIREMENTS_GUARANTEED_BY_PROVIDERS
from rag_server.infrastructure.catalogs.schemas import InfrastructureKind


class InfrastructureResolver:
    def __init__(self, *, connections: InfrastructureConnectionService) -> None:
        self._connections = connections

    def resolve(self, kind: InfrastructureKind) -> ConnectionKey | None:
        connection_id = self._connections.active_connection_id(kind)
        if connection_id is None:
            return None
        return ConnectionKey(
            connection_id=connection_id, revision=self._connections.revision_of(connection_id)
        )

    def resolve_required(self, kind: InfrastructureKind) -> ConnectionKey:
        key = self.resolve(kind)
        if key is None:
            raise MissingInfrastructureConnectionError(kind=kind)
        return key

    def resolve_strategy_key(self) -> ResolvedInfrastructureKey:
        return ResolvedInfrastructureKey(
            vector_store=self.resolve_required(InfrastructureKind.VECTOR_STORE),
            graph_store=self.resolve(InfrastructureKind.GRAPH_STORE),
            lexical_store=self.resolve_required(InfrastructureKind.LEXICAL_STORE),
        )

    def satisfied_strategy_requirements(self) -> frozenset[StrategyRequirement]:
        graph_store_configured = (
            self._connections.active_connection_id(InfrastructureKind.GRAPH_STORE) is not None
        )
        graph_requirements = (
            frozenset({StrategyRequirement.GRAPH_STORE}) if graph_store_configured else frozenset()
        )
        return REQUIREMENTS_GUARANTEED_BY_PROVIDERS | graph_requirements
