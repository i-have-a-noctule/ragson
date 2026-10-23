import { typesForKind } from "./infrastructure-catalog";
import type {
	CreateInfrastructureConnectionRequest,
	InfrastructureConnectionView,
	InfrastructureKind,
	InfrastructureType,
	InfrastructureTypeView,
	UpdateInfrastructureConnectionRequest,
} from "./infrastructure-types";

export interface InfrastructureFormValues {
	infrastructureType: InfrastructureType | null;
	displayName: string;
	settings: Record<string, string>;
	secrets: Record<string, string>;
	clearedSecrets: ReadonlySet<string>;
}

export function creatableTypes(
	infrastructureTypes: InfrastructureTypeView[],
	initialKind: InfrastructureKind | null,
) {
	const userCreatableTypes = infrastructureTypes.filter(
		(infrastructureType) => infrastructureType.user_creatable,
	);
	return initialKind
		? typesForKind(userCreatableTypes, initialKind)
		: userCreatableTypes;
}

export function valuesForType(
	infrastructureType: InfrastructureTypeView | undefined,
): InfrastructureFormValues {
	return {
		infrastructureType: infrastructureType?.infrastructure_type ?? null,
		displayName: infrastructureType?.display_name ?? "",
		settings: {},
		secrets: {},
		clearedSecrets: new Set(),
	};
}

export function initialValues(
	connection: InfrastructureConnectionView | null,
	selectableTypes: InfrastructureTypeView[],
	initialType: InfrastructureType | null = null,
): InfrastructureFormValues {
	if (!connection) {
		const preselected = selectableTypes.find(
			(infrastructureType) =>
				infrastructureType.infrastructure_type === initialType,
		);
		return valuesForType(preselected ?? selectableTypes[0]);
	}
	return {
		infrastructureType: connection.infrastructure_type,
		displayName: connection.display_name,
		settings: { ...connection.settings },
		secrets: {},
		clearedSecrets: new Set<string>(),
	};
}

const nonEmptyEntries = (values: Record<string, string>) =>
	Object.fromEntries(
		Object.entries(values).filter(([, fieldValue]) => fieldValue.trim() !== ""),
	);

export function withSecret(
	values: InfrastructureFormValues,
	fieldName: string,
	secretValue: string,
): InfrastructureFormValues {
	const clearedSecrets = new Set(values.clearedSecrets);
	clearedSecrets.delete(fieldName);
	return {
		...values,
		secrets: { ...values.secrets, [fieldName]: secretValue },
		clearedSecrets,
	};
}

export const withClearedSecret = (
	values: InfrastructureFormValues,
	fieldName: string,
): InfrastructureFormValues => ({
	...values,
	clearedSecrets: new Set([...values.clearedSecrets, fieldName]),
});

// The backend re-tests a connection whose settings change, so unchanged settings are not sent.
export function updateRequest(
	values: InfrastructureFormValues,
	connection: InfrastructureConnectionView,
): UpdateInfrastructureConnectionRequest {
	const secretChanges: Record<string, string | null> = {
		...nonEmptyEntries(values.secrets),
		...Object.fromEntries(
			[...values.clearedSecrets].map((fieldName) => [fieldName, null]),
		),
	};
	const trimmedDisplayName = values.displayName.trim();
	const submittedSettings = nonEmptyEntries(values.settings);
	const hasSettingsChanged =
		JSON.stringify(submittedSettings) !==
		JSON.stringify(nonEmptyEntries(connection.settings));
	return {
		display_name:
			trimmedDisplayName === connection.display_name
				? undefined
				: trimmedDisplayName,
		settings: hasSettingsChanged ? submittedSettings : undefined,
		secrets: Object.keys(secretChanges).length ? secretChanges : undefined,
	};
}

export function createRequest(
	values: InfrastructureFormValues,
): CreateInfrastructureConnectionRequest | null {
	if (!values.infrastructureType) return null;
	return {
		infrastructure_type: values.infrastructureType,
		display_name: values.displayName.trim(),
		settings: nonEmptyEntries(values.settings),
		secrets: nonEmptyEntries(values.secrets),
	};
}
