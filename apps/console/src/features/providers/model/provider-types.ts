import type { components } from "@/shared/api/schema.gen";

type Schemas = components["schemas"];

export type ProviderCapability = Schemas["ProviderCapability"];
export type ProviderRole = Schemas["ProviderRole"];
export type ProviderSelection = Schemas["ProviderSelection"];
export type ModelCallSettings = Schemas["ModelCallSettings"];
export type DefaultTemperatures = Schemas["DefaultTemperatures"];
export type ProviderProvenance = Schemas["ProviderProvenance"];
export type CredentialFieldView = Schemas["CredentialFieldView"];
export type ProviderTypeView = Schemas["ProviderTypeView"];
export type Subscription = Schemas["SubscriptionView"];
export type ProviderType = Schemas["ProviderType"];
export type ProviderCatalogResponse =
	Schemas["ConnectionCatalogResponse_ProviderTypeView_"];
export type ConnectionSource = Schemas["ConnectionSource"];
export type ConnectionState = Schemas["ConnectionState"];
export type ConnectionCheck = Schemas["ConnectionCheck"];
export type ConnectionFailureCause = Schemas["ConnectionFailureCause"];
export type ConnectionStatus = Schemas["ConnectionStatus"];
export type ProviderConnectionView = Schemas["ProviderConnectionView"];
export type CreateProviderConnectionRequest =
	Schemas["CreateProviderConnectionRequest"];
export type DraftConnectionTestRequest = Schemas["DraftConnectionTestRequest"];
export type UpdateProviderConnectionRequest =
	Schemas["UpdateProviderConnectionRequest"];
export type ProviderModelOption = Schemas["ProviderModelOption"];
export type RoleDefaultsView = Schemas["RoleDefaultsView"];
export type ModelVerification = Schemas["ModelVerification"];
export type RoleDefaultSource = RoleDefaultsView["sources"][string];
export type LocalModelState = Schemas["LocalModelState"];
export type LocalModelInfo = Schemas["LocalModelInfo"];
export type ModelBenchmark = Schemas["ModelBenchmark"];
export type LocalModelHardware = Schemas["LocalModelHardware"];

// The wire type allows null; the app leaves a role out instead.
export type ProviderSelections = Partial<
	Record<ProviderRole, ProviderSelection>
>;

export type CatalogFilter = "all" | ProviderCapability;

export type CatalogModelSource =
	"role_default" | "local" | "connection_catalog";

export interface RoleUsage {
	role: ProviderRole;
	viaFallback: boolean;
}

export interface CatalogModel {
	key: string;
	connectionId: string;
	connectionName: string;
	connectionState: ConnectionState | null;
	model: string;
	capability: ProviderCapability;
	source: CatalogModelSource;
	usedBy: RoleUsage[];
	localModel: LocalModelInfo | null;
}

export interface ConnectionModelOption {
	connectionId: string;
	option: ProviderModelOption;
}

export interface LocalModelRequest {
	modelId: string;
	capability: ProviderCapability;
}
