import {
	type CompatibleModelRow,
	type ModelUse,
	modelRowsOf,
	modelUsesOf,
	withModelRows,
} from "./compatible-models";
import { compareProviderPopularity } from "./provider-popularity";
import type {
	CreateProviderConnectionRequest,
	CredentialFieldView,
	DraftConnectionTestRequest,
	ProviderCapability,
	ProviderConnectionView,
	ProviderType,
	ProviderTypeView,
	UpdateProviderConnectionRequest,
} from "./provider-types";

const LOCAL_PROVIDER_TYPE: ProviderType = "local";

const PROVIDER_GROUPS: {
	label: string;
	providerTypes: ProviderType[] | null;
}[] = [
	{ label: "Hosted", providerTypes: null },
	{ label: "Local runtime", providerTypes: ["ollama"] },
	{
		label: "Cloud",
		providerTypes: ["azure_openai", "azure_ai", "bedrock", "vertex_ai"],
	},
	{
		label: "Compatible endpoints",
		providerTypes: ["openai_compatible", "anthropic_compatible"],
	},
];
const GROUPED_PROVIDER_TYPES = new Set(
	PROVIDER_GROUPS.flatMap((group) => group.providerTypes ?? []),
);

export interface ConnectionFormValues {
	providerType: ProviderType | null;
	displayName: string;
	capabilities: ReadonlySet<ProviderCapability>;
	settings: Record<string, string>;
	/** The models and prices of a compatible endpoint, which replace their fields in settings. */
	modelRows: readonly CompatibleModelRow[];
	modelUses: readonly ModelUse[];
	secrets: Record<string, string>;
	clearedSecrets: ReadonlySet<string>;
}

export const isSecretField = (field: CredentialFieldView) =>
	field.kind === "secret" || field.kind === "json_secret";

const creatableTypes = (providerTypes: ProviderTypeView[]) =>
	providerTypes.filter(
		(providerType) => providerType.provider_type !== LOCAL_PROVIDER_TYPE,
	);

function valuesForType(
	providerType: ProviderTypeView | undefined,
): ConnectionFormValues {
	return {
		providerType: providerType?.provider_type ?? null,
		displayName: providerType?.display_name ?? "",
		capabilities: new Set(providerType?.capabilities ?? []),
		settings: {},
		modelRows: [],
		modelUses: modelUsesOf(providerType?.credential_fields ?? []),
		secrets: {},
		clearedSecrets: new Set(),
	};
}

export function initialValues(
	connection: ProviderConnectionView | null,
	providerTypes: ProviderTypeView[],
	initialProviderType: ProviderType | null = null,
): ConnectionFormValues {
	if (!connection) {
		const offeredTypes = creatableTypes(providerTypes);
		const preselected = offeredTypes.find(
			(providerType) => providerType.provider_type === initialProviderType,
		);
		return valuesForType(preselected ?? offeredTypes[0]);
	}
	const modelUses = modelUsesOf(
		providerTypes.find(
			(providerType) => providerType.provider_type === connection.provider_type,
		)?.credential_fields ?? [],
	);
	return {
		providerType: connection.provider_type,
		displayName: connection.display_name,
		capabilities: new Set(connection.enabled_capabilities),
		settings: { ...connection.settings },
		modelRows: modelRowsOf(connection.settings, modelUses),
		modelUses,
		secrets: {},
		clearedSecrets: new Set(),
	};
}

export function groupedProviderTypes(providerTypes: ProviderTypeView[]) {
	const offeredTypes = creatableTypes(providerTypes).sort((first, second) =>
		compareProviderPopularity(first.provider_type, second.provider_type),
	);
	const typesWithoutPlan = offeredTypes.filter(
		(providerType) => !providerType.subscription,
	);
	return [
		{
			label: "Subscriptions",
			providerTypes: offeredTypes.filter(
				(providerType) => providerType.subscription,
			),
		},
		...PROVIDER_GROUPS.map((group) => ({
			label: group.label,
			providerTypes: typesWithoutPlan.filter((providerType) =>
				group.providerTypes
					? group.providerTypes.includes(providerType.provider_type)
					: !GROUPED_PROVIDER_TYPES.has(providerType.provider_type),
			),
		})),
	];
}

export const nonEmptyEntries = (values: Record<string, string>) =>
	Object.fromEntries(
		Object.entries(values).filter(([, fieldValue]) => fieldValue.trim() !== ""),
	);

const savedSettingsOf = (values: ConnectionFormValues) =>
	nonEmptyEntries(
		withModelRows(values.settings, values.modelRows, values.modelUses),
	);

export function withCapability(
	values: ConnectionFormValues,
	capability: ProviderCapability,
	isSelected: boolean,
): ConnectionFormValues {
	const nextCapabilities = new Set(values.capabilities);
	if (isSelected) nextCapabilities.add(capability);
	else nextCapabilities.delete(capability);
	return { ...values, capabilities: nextCapabilities };
}

export function withSecret(
	values: ConnectionFormValues,
	fieldName: string,
	secretValue: string,
): ConnectionFormValues {
	const clearedSecrets = new Set(values.clearedSecrets);
	clearedSecrets.delete(fieldName);
	return {
		...values,
		secrets: { ...values.secrets, [fieldName]: secretValue },
		clearedSecrets,
	};
}

export const withClearedSecret = (
	values: ConnectionFormValues,
	fieldName: string,
): ConnectionFormValues => ({
	...values,
	clearedSecrets: new Set([...values.clearedSecrets, fieldName]),
});

export function updateRequest(
	values: ConnectionFormValues,
	connection: ProviderConnectionView,
): UpdateProviderConnectionRequest {
	const secretChanges: Record<string, string | null> = {
		...nonEmptyEntries(values.secrets),
		...Object.fromEntries(
			[...values.clearedSecrets].map((fieldName) => [fieldName, null]),
		),
	};
	const trimmedDisplayName = values.displayName.trim();
	return {
		display_name:
			trimmedDisplayName === connection.display_name
				? undefined
				: trimmedDisplayName,
		enabled_capabilities: [...values.capabilities],
		settings: savedSettingsOf(values),
		secrets: Object.keys(secretChanges).length ? secretChanges : undefined,
	};
}

export function createRequest(
	values: ConnectionFormValues,
): CreateProviderConnectionRequest | null {
	if (!values.providerType) return null;
	return {
		provider_type: values.providerType,
		display_name: values.displayName.trim(),
		enabled_capabilities: [...values.capabilities],
		settings: savedSettingsOf(values),
		secrets: nonEmptyEntries(values.secrets),
	};
}

/** The form as it is now, for a test before it is saved; an edit reuses the saved secrets left empty. */
export function draftTestRequest(
	values: ConnectionFormValues,
	connection: ProviderConnectionView | null,
): DraftConnectionTestRequest | null {
	const request = createRequest(values);
	if (!request) return null;
	return {
		...request,
		display_name: request.display_name || values.providerType || "draft",
		edited_connection_id: connection?.connection_id ?? null,
	};
}

export function secretPlaceholderFor(
	field: CredentialFieldView,
	secretHint: string | undefined,
	isCleared: boolean,
) {
	if (isCleared) return "Cleared on save";
	if (secretHint) return `Saved: ${secretHint}. Leave empty to keep it.`;
	return field.placeholder ?? undefined;
}

export function describeReadOnlySource(
	connection: ProviderConnectionView,
	providerType: ProviderTypeView | undefined,
): string {
	if (connection.source === "builtin")
		return "Always available. Download its models in the Models view.";
	const variables = providerType?.environment_variables.join(", ");
	return variables
		? `Configured from environment variables: ${variables}`
		: "Configured from environment variables.";
}
