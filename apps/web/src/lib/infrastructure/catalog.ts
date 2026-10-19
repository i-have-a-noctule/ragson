import type {
	InfrastructureConnectionView,
	InfrastructureKind,
	InfrastructureTypeView,
} from './schemas';

export const typesForKind = (types: InfrastructureTypeView[], kind: InfrastructureKind) =>
	types.filter((infrastructureType) => infrastructureType.kind === kind);

export const connectionsForKind = (connections: InfrastructureConnectionView[], kind: InfrastructureKind) =>
	connections.filter((connection) => connection.kind === kind);

export const activeConnectionOf = (connections: InfrastructureConnectionView[], kind: InfrastructureKind) =>
	connectionsForKind(connections, kind).find((connection) => connection.active) ?? null;

export const describeVersionRequirement = (infrastructureType: InfrastructureTypeView) =>
	infrastructureType.minimum_server_version
		? `Requires ${infrastructureType.server_product} ${infrastructureType.minimum_server_version} or newer.`
		: `${infrastructureType.server_product} is a managed service, so there is no server version to check.`;
