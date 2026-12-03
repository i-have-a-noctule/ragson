import type { components } from "@/shared/api/schema.gen";

type Schemas = components["schemas"];

export type InfrastructureKind = Schemas["InfrastructureKind"];
export type ConnectionState = Schemas["ConnectionState"];
export type InfrastructureType = Schemas["InfrastructureType"];
export type InfrastructureTypeView = Schemas["InfrastructureTypeView"];
export type InfrastructureCatalogResponse =
	Schemas["ConnectionCatalogResponse_InfrastructureTypeView_"];
export type InfrastructureConnectionView =
	Schemas["InfrastructureConnectionView"];
export type InfrastructureDefaultsView = Schemas["InfrastructureDefaultsView"];
export type InfrastructureDefaultSource =
	InfrastructureDefaultsView["sources"][string];
export type InfrastructureChange = Schemas["InfrastructureChange"];
export type DatabaseCopyStatus = Schemas["DatabaseCopyStatus"];
export type CreateInfrastructureConnectionRequest =
	Schemas["CreateInfrastructureConnectionRequest"];
export type UpdateInfrastructureConnectionRequest =
	Schemas["UpdateInfrastructureConnectionRequest"];
