import { X } from 'lucide-react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { type SyntheticEvent, useState } from 'react';
import { CredentialInput, isSecretField } from '@/components/providers/CredentialInput';
import { Alert } from '@/components/shared/Alert';
import { createInfrastructureConnection, messageOf, updateInfrastructureConnection } from '@/lib/api';
import { describeVersionRequirement, typesForKind } from '@/lib/infrastructure/catalog';
import {
	INFRASTRUCTURE_KINDS,
	type InfrastructureConnectionView,
	type InfrastructureKind,
	type InfrastructureType,
	type InfrastructureTypeView,
	KIND_LABELS,
	type UpdateInfrastructureConnectionRequest,
} from '@/lib/infrastructure/schemas';

const DISPLAY_NAME_MAX_LENGTH = 80;

interface InfrastructureConnectionFormProps {
	isOpen: boolean;
	infrastructureTypes: InfrastructureTypeView[];
	connection: InfrastructureConnectionView | null;
	initialKind: InfrastructureKind | null;
	secretsStorageAvailable: boolean;
	onClose: () => void;
	onSaved: () => void;
}

interface FormValues {
	infrastructureType: InfrastructureType | '';
	displayName: string;
	settings: Record<string, string>;
	secrets: Record<string, string>;
	clearedSecrets: ReadonlySet<string>;
}

function creatableTypes(infrastructureTypes: InfrastructureTypeView[], initialKind: InfrastructureKind | null) {
	const userCreatableTypes = infrastructureTypes.filter((infrastructureType) => infrastructureType.user_creatable);
	return initialKind ? typesForKind(userCreatableTypes, initialKind) : userCreatableTypes;
}

function valuesForType(infrastructureType: InfrastructureTypeView | undefined): FormValues {
	return {
		infrastructureType: infrastructureType?.infrastructure_type ?? '',
		displayName: infrastructureType?.display_name ?? '',
		settings: {},
		secrets: {},
		clearedSecrets: new Set(),
	};
}

function initialValues(connection: InfrastructureConnectionView | null, selectableTypes: InfrastructureTypeView[]) {
	if (!connection) return valuesForType(selectableTypes[0]);
	return {
		infrastructureType: connection.infrastructure_type,
		displayName: connection.display_name,
		settings: { ...connection.settings },
		secrets: {},
		clearedSecrets: new Set<string>(),
	};
}

function nonEmptyEntries(values: Record<string, string>): Record<string, string> {
	return Object.fromEntries(Object.entries(values).filter(([, fieldValue]) => fieldValue.trim() !== ''));
}

function updateRequest(values: FormValues, connection: InfrastructureConnectionView): UpdateInfrastructureConnectionRequest {
	const secretChanges: Record<string, string | null> = {
		...nonEmptyEntries(values.secrets),
		...Object.fromEntries([...values.clearedSecrets].map((fieldName) => [fieldName, null])),
	};
	const trimmedDisplayName = values.displayName.trim();
	const submittedSettings = nonEmptyEntries(values.settings);
	const hasSettingsChanged = JSON.stringify(submittedSettings) !== JSON.stringify(nonEmptyEntries(connection.settings));
	return {
		display_name: trimmedDisplayName === connection.display_name ? undefined : trimmedDisplayName,
		settings: hasSettingsChanged ? submittedSettings : undefined,
		secrets: Object.keys(secretChanges).length ? secretChanges : undefined,
	};
}

async function saveConnection(values: FormValues, connection: InfrastructureConnectionView | null): Promise<void> {
	if (connection) {
		await updateInfrastructureConnection(connection.connection_id, updateRequest(values, connection));
		return;
	}
	if (!values.infrastructureType) return;
	await createInfrastructureConnection({
		infrastructure_type: values.infrastructureType,
		display_name: values.displayName.trim(),
		settings: nonEmptyEntries(values.settings),
		secrets: nonEmptyEntries(values.secrets),
	});
}

function withSecret(values: FormValues, fieldName: string, secretValue: string): FormValues {
	const clearedSecrets = new Set(values.clearedSecrets);
	clearedSecrets.delete(fieldName);
	return { ...values, secrets: { ...values.secrets, [fieldName]: secretValue }, clearedSecrets };
}

function TypeField({
	selectableTypes,
	infrastructureType,
	onChange,
}: {
	selectableTypes: InfrastructureTypeView[];
	infrastructureType: InfrastructureTypeView | undefined;
	onChange: (nextType: InfrastructureTypeView | undefined) => void;
}) {
	const kindGroups = INFRASTRUCTURE_KINDS.map((kind) => ({ kind, types: typesForKind(selectableTypes, kind) })).filter(
		(group) => group.types.length > 0,
	);
	return (
		<div className="field">
			<label className="field-label" htmlFor="infrastructure-type">
				Type
			</label>
			<select
				id="infrastructure-type"
				className="select-input"
				value={infrastructureType?.infrastructure_type ?? ''}
				onChange={(event) =>
					onChange(selectableTypes.find((candidate) => candidate.infrastructure_type === event.target.value))
				}
			>
				{kindGroups.map((group) => (
					<optgroup key={group.kind} label={KIND_LABELS[group.kind]}>
						{group.types.map((candidate) => (
							<option key={candidate.infrastructure_type} value={candidate.infrastructure_type}>
								{candidate.display_name}
							</option>
						))}
					</optgroup>
				))}
			</select>
			{infrastructureType && (
				<>
					<p className="hint">{describeVersionRequirement(infrastructureType)}</p>
					<a className="side-link" href={infrastructureType.documentation_url} target="_blank" rel="noreferrer">
						{infrastructureType.display_name} documentation
					</a>
				</>
			)}
		</div>
	);
}

function FormBody({
	infrastructureTypes,
	connection,
	initialKind,
	secretsStorageAvailable,
	onSaved,
}: Omit<InfrastructureConnectionFormProps, 'isOpen' | 'onClose'>) {
	const selectableTypes = creatableTypes(infrastructureTypes, initialKind);
	const [values, setValues] = useState<FormValues>(() => initialValues(connection, selectableTypes));
	const [error, setError] = useState<string | null>(null);
	const [isSaving, setIsSaving] = useState(false);
	const infrastructureType = infrastructureTypes.find(
		(candidate) => candidate.infrastructure_type === values.infrastructureType,
	);
	const needsSecrets = infrastructureType?.credential_fields.some((field) => isSecretField(field) && field.required) ?? false;

	const submit = async (event: SyntheticEvent) => {
		event.preventDefault();
		setIsSaving(true);
		setError(null);
		try {
			await saveConnection(values, connection);
			onSaved();
		} catch (saveError) {
			setError(messageOf(saveError, 'The connection could not be saved.'));
		} finally {
			setIsSaving(false);
		}
	};

	return (
		<form className="drawer-body" noValidate onSubmit={(event) => void submit(event)}>
			{!connection && (
				<TypeField
					selectableTypes={selectableTypes}
					infrastructureType={infrastructureType}
					onChange={(nextType) => setValues(valuesForType(nextType))}
				/>
			)}
			<div className="field">
				<label className="field-label" htmlFor="infrastructure-connection-name">
					Name
				</label>
				<input
					id="infrastructure-connection-name"
					className="field-input"
					value={values.displayName}
					maxLength={DISPLAY_NAME_MAX_LENGTH}
					required
					onChange={(event) => setValues({ ...values, displayName: event.target.value })}
				/>
			</div>
			{!secretsStorageAvailable && needsSecrets && (
				<Alert announces={false}>
					Secret fields are disabled until rag-backend has PROVIDER_SECRETS_MASTER_KEYS set.
				</Alert>
			)}
			{infrastructureType?.credential_fields.map((field) => (
				<CredentialInput
					key={`${values.infrastructureType}-${field.name}`}
					field={field}
					settingValue={values.settings[field.name] ?? ''}
					secretValue={values.secrets[field.name] ?? ''}
					secretHint={connection?.secret_hints[field.name]}
					isCleared={values.clearedSecrets.has(field.name)}
					secretsStorageAvailable={secretsStorageAvailable}
					onSettingChange={(fieldName, fieldValue) =>
						setValues({ ...values, settings: { ...values.settings, [fieldName]: fieldValue } })
					}
					onSecretChange={(fieldName, fieldValue) => setValues(withSecret(values, fieldName, fieldValue))}
					onSecretClear={(fieldName) =>
						setValues({ ...values, clearedSecrets: new Set([...values.clearedSecrets, fieldName]) })
					}
				/>
			))}
			{error && <Alert>{error}</Alert>}
			<div className="drawer-actions">
				<DialogPrimitive.Close className="btn btn-quiet">Cancel</DialogPrimitive.Close>
				<button
					type="submit"
					className="btn btn-primary"
					disabled={isSaving || !values.infrastructureType}
					aria-busy={isSaving || undefined}
				>
					{isSaving ? 'Saving' : connection ? 'Save changes' : 'Add connection'}
				</button>
			</div>
		</form>
	);
}

export function InfrastructureConnectionForm({ isOpen, onClose, connection, ...formProps }: InfrastructureConnectionFormProps) {
	return (
		<DialogPrimitive.Root open={isOpen} onOpenChange={(nextIsOpen) => !nextIsOpen && onClose()}>
			<DialogPrimitive.Portal>
				<DialogPrimitive.Overlay className="drawer-backdrop" />
				<DialogPrimitive.Content className="drawer" aria-describedby={undefined}>
					<div className="drawer-panel">
						<header className="drawer-head">
							<DialogPrimitive.Title className="drawer-title">
								{connection ? `Edit ${connection.display_name}` : 'Add a connection'}
							</DialogPrimitive.Title>
							<DialogPrimitive.Close className="drawer-close" aria-label="Close">
								<X aria-hidden="true" />
							</DialogPrimitive.Close>
						</header>
						{isOpen && (
							<FormBody
								key={connection?.connection_id ?? `new-${formProps.initialKind ?? 'any'}`}
								connection={connection}
								{...formProps}
							/>
						)}
					</div>
				</DialogPrimitive.Content>
			</DialogPrimitive.Portal>
		</DialogPrimitive.Root>
	);
}
