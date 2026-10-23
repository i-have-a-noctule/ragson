import { Check, Plus, X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { type SyntheticEvent, useState } from "react";

import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectLabel,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import {
	useCreateProviderConnection,
	useUpdateProviderConnection,
} from "../api/provider-mutations";
import {
	type ConnectionFormValues,
	createRequest,
	groupedProviderTypes,
	initialValues,
	isSecretField,
	updateRequest,
	valuesForProviderType,
	withCapability,
	withClearedSecret,
	withSecret,
} from "../model/connection-form";
import { CAPABILITY_LABELS } from "../model/provider-roles";
import type {
	ProviderCapability,
	ProviderConnectionView,
	ProviderType,
	ProviderTypeView,
} from "../model/provider-types";
import { CredentialInput } from "./CredentialInput";

const DISPLAY_NAME_MAX_LENGTH = 80;
const NO_CAPABILITY_ERROR = "Keep at least one capability.";
const NO_PROVIDER_ERROR = "Pick a provider.";

interface ConnectionFormProps {
	isOpen: boolean;
	providerTypes: ProviderTypeView[];
	connection: ProviderConnectionView | null;
	initialProviderType: ProviderType | null;
	connectedProviderTypes: ReadonlySet<ProviderType>;
	secretsStorageAvailable: boolean;
	onClose: () => void;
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
							<span className="check-row-title is-large">
								{CAPABILITY_LABELS[capability]}
							</span>
						</span>
					</label>
				))}
			</div>
			<p className="hint">
				{providerType.user_selectable_capabilities
					? "Pick what this endpoint actually serves."
					: "Uncheck anything you do not want this connection used for."}
			</p>
		</fieldset>
	);
}

function ProviderTypeField({
	providerTypes,
	providerType,
	connectedProviderTypes,
	onChange,
}: {
	providerTypes: ProviderTypeView[];
	providerType: ProviderTypeView | undefined;
	connectedProviderTypes: ReadonlySet<ProviderType>;
	onChange: (nextProviderType: string) => void;
}) {
	return (
		<div className="field">
			<Label htmlFor="provider-type">Provider</Label>
			<Select
				value={providerType?.provider_type ?? ""}
				onValueChange={onChange}
			>
				<SelectTrigger id="provider-type">
					<SelectValue placeholder="Pick a provider" />
				</SelectTrigger>
				<SelectContent>
					{groupedProviderTypes(providerTypes).map((group) => (
						<SelectGroup key={group.label}>
							<SelectLabel>{group.label}</SelectLabel>
							{group.providerTypes.map((candidate) => (
								<SelectItem
									key={candidate.provider_type}
									value={candidate.provider_type}
								>
									{candidate.display_name}
									{connectedProviderTypes.has(candidate.provider_type) && (
										<span className="menu-item-meta"> · connected</span>
									)}
								</SelectItem>
							))}
						</SelectGroup>
					))}
				</SelectContent>
			</Select>
			{providerType && (
				<a
					className="side-link"
					href={providerType.documentation_url}
					target="_blank"
					rel="noreferrer"
				>
					{providerType.display_name} documentation
				</a>
			)}
		</div>
	);
}

function FormBody({
	providerTypes,
	connection,
	initialProviderType,
	connectedProviderTypes,
	secretsStorageAvailable,
	onClose,
}: Omit<ConnectionFormProps, "isOpen">) {
	const createConnection = useCreateProviderConnection();
	const updateConnection = useUpdateProviderConnection();
	const [values, setValues] = useState<ConnectionFormValues>(() =>
		initialValues(connection, providerTypes, initialProviderType),
	);
	const [error, setError] = useState<string | null>(null);
	const isSaving = createConnection.isPending || updateConnection.isPending;
	const providerType = providerTypes.find(
		(candidate) => candidate.provider_type === values.providerType,
	);
	const needsSecrets =
		providerType?.credential_fields.some(
			(field) => isSecretField(field) && field.required,
		) ?? false;

	const submit = async (event: SyntheticEvent) => {
		event.preventDefault();
		if (values.capabilities.size === 0) {
			setError(NO_CAPABILITY_ERROR);
			return;
		}
		const creation = connection ? null : createRequest(values);
		if (!connection && !creation) {
			setError(NO_PROVIDER_ERROR);
			return;
		}
		setError(null);
		try {
			if (connection) {
				await updateConnection.mutateAsync({
					connectionId: connection.connection_id,
					changes: updateRequest(values, connection),
				});
			} else if (creation) {
				await createConnection.mutateAsync(creation);
			}
			onClose();
		} catch (saveError) {
			setError(messageOf(saveError, "The connection could not be saved."));
		}
	};

	return (
		<form
			className="drawer-body scroll-visible"
			noValidate
			onSubmit={(event) => void submit(event)}
		>
			{!connection && (
				<ProviderTypeField
					providerTypes={providerTypes}
					providerType={providerType}
					connectedProviderTypes={connectedProviderTypes}
					onChange={(nextProviderType) =>
						setValues(valuesForProviderType(providerTypes, nextProviderType))
					}
				/>
			)}
			<div className="field">
				<Label htmlFor="connection-name">Name</Label>
				<Input
					id="connection-name"
					value={values.displayName}
					maxLength={DISPLAY_NAME_MAX_LENGTH}
					required
					onChange={(event) =>
						setValues({ ...values, displayName: event.target.value })
					}
				/>
			</div>
			{!secretsStorageAvailable && needsSecrets && (
				<Alert announces={false}>
					Secret fields are disabled until rag-backend has
					PROVIDER_SECRETS_MASTER_KEYS set.
				</Alert>
			)}
			{providerType?.credential_fields.map((field) => (
				<CredentialInput
					key={`${values.providerType}-${field.name}`}
					field={field}
					settingValue={values.settings[field.name] ?? ""}
					secretValue={values.secrets[field.name] ?? ""}
					secretHint={connection?.secret_hints[field.name]}
					isCleared={values.clearedSecrets.has(field.name)}
					secretsStorageAvailable={secretsStorageAvailable}
					onSettingChange={(fieldName, fieldValue) =>
						setValues({
							...values,
							settings: { ...values.settings, [fieldName]: fieldValue },
						})
					}
					onSecretChange={(fieldName, fieldValue) =>
						setValues(withSecret(values, fieldName, fieldValue))
					}
					onSecretClear={(fieldName) =>
						setValues(withClearedSecret(values, fieldName))
					}
				/>
			))}
			{providerType && (
				<CapabilityChecks
					providerType={providerType}
					selected={values.capabilities}
					onToggle={(capability, isSelected) =>
						setValues(withCapability(values, capability, isSelected))
					}
				/>
			)}
			{error && <Alert>{error}</Alert>}
			<div className="drawer-actions">
				<Button asChild variant="quiet">
					<DialogPrimitive.Close>Cancel</DialogPrimitive.Close>
				</Button>
				<Button
					type="submit"
					variant="primary"
					disabled={isSaving}
					aria-busy={isSaving || undefined}
				>
					{connection ? (
						<Check size={14} aria-hidden="true" />
					) : (
						<Plus size={14} aria-hidden="true" />
					)}
					{isSaving ? "Saving" : connection ? "Save changes" : "Add connection"}
				</Button>
			</div>
		</form>
	);
}

export function ConnectionForm({
	isOpen,
	onClose,
	connection,
	...formProps
}: ConnectionFormProps) {
	return (
		<DialogPrimitive.Root
			open={isOpen}
			onOpenChange={(nextIsOpen) => !nextIsOpen && onClose()}
		>
			<DialogPrimitive.Portal>
				<DialogPrimitive.Overlay className="drawer-backdrop" />
				<DialogPrimitive.Content
					className="drawer"
					aria-describedby={undefined}
				>
					<div className="drawer-panel">
						<header className="drawer-head">
							<DialogPrimitive.Title className="drawer-title">
								{connection
									? `Edit ${connection.display_name}`
									: "Add a connection"}
							</DialogPrimitive.Title>
							<DialogPrimitive.Close
								className="drawer-close"
								aria-label="Close"
							>
								<X aria-hidden="true" />
							</DialogPrimitive.Close>
						</header>
						{isOpen && (
							<FormBody
								key={
									connection?.connection_id ??
									`new-${formProps.initialProviderType ?? "any"}`
								}
								connection={connection}
								onClose={onClose}
								{...formProps}
							/>
						)}
					</div>
				</DialogPrimitive.Content>
			</DialogPrimitive.Portal>
		</DialogPrimitive.Root>
	);
}
