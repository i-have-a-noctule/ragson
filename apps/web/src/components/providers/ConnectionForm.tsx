import { Check, X } from 'lucide-react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { type SyntheticEvent, useState } from 'react';
import { CredentialInput, isSecretField } from '@/components/providers/CredentialInput';
import { Alert } from '@/components/shared/Alert';
import { createProviderConnection, messageOf, updateProviderConnection } from '@/lib/api';
import {
	CAPABILITY_LABELS,
	type ProviderCapability,
	type ProviderConnectionView,
	type ProviderTypeView,
	type UpdateProviderConnectionRequest,
} from '@/lib/providers/schemas';

const LOCAL_PROVIDER_TYPE = 'local';
const DISPLAY_NAME_MAX_LENGTH = 80;
const NO_CAPABILITY_ERROR = 'Keep at least one capability.';
const PROVIDER_GROUPS: { label: string; providerTypes: string[] | null }[] = [
	{ label: 'Cloud', providerTypes: ['azure_openai', 'azure_ai', 'bedrock', 'vertex_ai'] },
	{ label: 'Compatible endpoints', providerTypes: ['openai_compatible', 'anthropic_compatible'] },
	{ label: 'Local runtime', providerTypes: ['ollama'] },
	{ label: 'Hosted', providerTypes: null },
];
const GROUPED_PROVIDER_TYPES = new Set(PROVIDER_GROUPS.flatMap((group) => group.providerTypes ?? []));

interface ConnectionFormProps {
	isOpen: boolean;
	providerTypes: ProviderTypeView[];
	connection: ProviderConnectionView | null;
	secretsStorageAvailable: boolean;
	onClose: () => void;
	onSaved: () => void;
}

interface FormValues {
	providerType: string;
	displayName: string;
	capabilities: ReadonlySet<ProviderCapability>;
	settings: Record<string, string>;
	secrets: Record<string, string>;
	clearedSecrets: ReadonlySet<string>;
}

function initialValues(connection: ProviderConnectionView | null, providerTypes: ProviderTypeView[]): FormValues {
	if (connection) {
		return {
			providerType: connection.provider_type,
			displayName: connection.display_name,
			capabilities: new Set(connection.enabled_capabilities),
			settings: { ...connection.settings },
			secrets: {},
			clearedSecrets: new Set(),
		};
	}
	const firstType = providerTypes.find((providerType) => providerType.provider_type !== LOCAL_PROVIDER_TYPE);
	return {
		providerType: firstType?.provider_type ?? '',
		displayName: firstType?.display_name ?? '',
		capabilities: new Set(firstType?.capabilities ?? []),
		settings: {},
		secrets: {},
		clearedSecrets: new Set(),
	};
}

function groupedProviderTypes(providerTypes: ProviderTypeView[]) {
	const creatableTypes = providerTypes.filter((providerType) => providerType.provider_type !== LOCAL_PROVIDER_TYPE);
	return PROVIDER_GROUPS.map((group) => ({
		label: group.label,
		providerTypes: creatableTypes.filter((providerType) =>
			group.providerTypes
				? group.providerTypes.includes(providerType.provider_type)
				: !GROUPED_PROVIDER_TYPES.has(providerType.provider_type),
		),
	}));
}

function nonEmptyEntries(values: Record<string, string>): Record<string, string> {
	return Object.fromEntries(Object.entries(values).filter(([, fieldValue]) => fieldValue.trim() !== ''));
}

function updateRequest(values: FormValues, connection: ProviderConnectionView): UpdateProviderConnectionRequest {
	const secretChanges: Record<string, string | null> = {
		...nonEmptyEntries(values.secrets),
		...Object.fromEntries([...values.clearedSecrets].map((fieldName) => [fieldName, null])),
	};
	const trimmedDisplayName = values.displayName.trim();
	return {
		display_name: trimmedDisplayName === connection.display_name ? undefined : trimmedDisplayName,
		enabled_capabilities: [...values.capabilities],
		settings: nonEmptyEntries(values.settings),
		secrets: Object.keys(secretChanges).length ? secretChanges : undefined,
	};
}

function CapabilityChecks({
	providerType,
	selected,
	onToggle,
}: {
	providerType: ProviderTypeView;
	selected: ReadonlySet<ProviderCapability>;
	onToggle: (capability: ProviderCapability, isSelected: boolean) => void;
}) {
	return (
		<fieldset className="field">
			<legend className="field-label">Capabilities</legend>
			<div className="capability-checks">
				{providerType.capabilities.map((capability) => (
					<label key={capability} className="check-row">
						<input
							type="checkbox"
							checked={selected.has(capability)}
							onChange={(event) => onToggle(capability, event.target.checked)}
						/>
						<span className="check-box" aria-hidden="true">
							<Check strokeWidth={3} />
						</span>
						<span className="check-row-text">
							<span className="check-row-title is-large">{CAPABILITY_LABELS[capability]}</span>
						</span>
					</label>
				))}
			</div>
			<p className="hint">
				{providerType.user_selectable_capabilities
					? 'Pick what this endpoint actually serves.'
					: 'Uncheck anything you do not want this connection used for.'}
			</p>
		</fieldset>
	);
}

function valuesForProviderType(providerTypes: ProviderTypeView[], nextProviderType: string): FormValues {
	const nextType = providerTypes.find((candidate) => candidate.provider_type === nextProviderType);
	return {
		...initialValues(null, providerTypes),
		providerType: nextProviderType,
		displayName: nextType?.display_name ?? '',
		capabilities: new Set(nextType?.capabilities ?? []),
	};
}

function withCapability(values: FormValues, capability: ProviderCapability, isSelected: boolean): FormValues {
	const nextCapabilities = new Set(values.capabilities);
	if (isSelected) nextCapabilities.add(capability);
	else nextCapabilities.delete(capability);
	return { ...values, capabilities: nextCapabilities };
}

function withSecret(values: FormValues, fieldName: string, secretValue: string): FormValues {
	const clearedSecrets = new Set(values.clearedSecrets);
	clearedSecrets.delete(fieldName);
	return { ...values, secrets: { ...values.secrets, [fieldName]: secretValue }, clearedSecrets };
}

async function saveConnection(values: FormValues, connection: ProviderConnectionView | null): Promise<void> {
	if (connection) {
		await updateProviderConnection(connection.connection_id, updateRequest(values, connection));
		return;
	}
	await createProviderConnection({
		provider_type: values.providerType,
		display_name: values.displayName.trim(),
		enabled_capabilities: [...values.capabilities],
		settings: nonEmptyEntries(values.settings),
		secrets: nonEmptyEntries(values.secrets),
	});
}

function ProviderTypeField({
	providerTypes,
	providerType,
	onChange,
}: {
	providerTypes: ProviderTypeView[];
	providerType: ProviderTypeView | undefined;
	onChange: (nextProviderType: string) => void;
}) {
	return (
		<div className="field">
			<label className="field-label" htmlFor="provider-type">
				Provider
			</label>
			<select
				id="provider-type"
				className="select-input"
				value={providerType?.provider_type ?? ''}
				onChange={(event) => onChange(event.target.value)}
			>
				{groupedProviderTypes(providerTypes).map((group) => (
					<optgroup key={group.label} label={group.label}>
						{group.providerTypes.map((candidate) => (
							<option key={candidate.provider_type} value={candidate.provider_type}>
								{candidate.display_name}
							</option>
						))}
					</optgroup>
				))}
			</select>
			{providerType && (
				<a className="side-link" href={providerType.documentation_url} target="_blank" rel="noreferrer">
					{providerType.display_name} documentation
				</a>
			)}
		</div>
	);
}

function FormBody({
	providerTypes,
	connection,
	secretsStorageAvailable,
	onSaved,
}: Omit<ConnectionFormProps, 'isOpen' | 'onClose'>) {
	const [values, setValues] = useState<FormValues>(() => initialValues(connection, providerTypes));
	const [error, setError] = useState<string | null>(null);
	const [isSaving, setIsSaving] = useState(false);
	const providerType = providerTypes.find((candidate) => candidate.provider_type === values.providerType);
	const needsSecrets = providerType?.credential_fields.some((field) => isSecretField(field) && field.required) ?? false;

	const submit = async (event: SyntheticEvent) => {
		event.preventDefault();
		if (values.capabilities.size === 0) {
			setError(NO_CAPABILITY_ERROR);
			return;
		}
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
				<ProviderTypeField
					providerTypes={providerTypes}
					providerType={providerType}
					onChange={(nextProviderType) => setValues(valuesForProviderType(providerTypes, nextProviderType))}
				/>
			)}
			<div className="field">
				<label className="field-label" htmlFor="connection-name">
					Name
				</label>
				<input
					id="connection-name"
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
			{providerType?.credential_fields.map((field) => (
				<CredentialInput
					key={`${values.providerType}-${field.name}`}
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
			{providerType && (
				<CapabilityChecks
					providerType={providerType}
					selected={values.capabilities}
					onToggle={(capability, isSelected) => setValues(withCapability(values, capability, isSelected))}
				/>
			)}
			{error && <Alert>{error}</Alert>}
			<div className="drawer-actions">
				<DialogPrimitive.Close className="btn btn-quiet">Cancel</DialogPrimitive.Close>
				<button type="submit" className="btn btn-primary" disabled={isSaving} aria-busy={isSaving || undefined}>
					{isSaving ? 'Saving' : connection ? 'Save changes' : 'Add connection'}
				</button>
			</div>
		</form>
	);
}

export function ConnectionForm({ isOpen, onClose, connection, ...formProps }: ConnectionFormProps) {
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
						{isOpen && <FormBody key={connection?.connection_id ?? 'new'} connection={connection} {...formProps} />}
					</div>
				</DialogPrimitive.Content>
			</DialogPrimitive.Portal>
		</DialogPrimitive.Root>
	);
}
