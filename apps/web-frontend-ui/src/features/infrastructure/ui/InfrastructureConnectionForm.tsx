import { Check, Plus, X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { type SyntheticEvent, useState } from "react";
import { CredentialInput, isSecretField } from "@/features/providers";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import {
	useCreateInfrastructureConnection,
	useUpdateInfrastructureConnection,
} from "../api/infrastructure-mutations";
import {
	creatableTypes,
	createRequest,
	type InfrastructureFormValues,
	initialValues,
	updateRequest,
	valuesForType,
	withClearedSecret,
	withSecret,
} from "../model/connection-form";
import {
	describeVersionRequirement,
	INFRASTRUCTURE_KINDS,
	KIND_LABELS,
	typesForKind,
} from "../model/infrastructure-catalog";
import type {
	InfrastructureConnectionView,
	InfrastructureKind,
	InfrastructureTypeView,
} from "../model/infrastructure-types";

const DISPLAY_NAME_MAX_LENGTH = 80;

interface InfrastructureConnectionFormProps {
	isOpen: boolean;
	infrastructureTypes: InfrastructureTypeView[];
	connection: InfrastructureConnectionView | null;
	initialKind: InfrastructureKind | null;
	secretsStorageAvailable: boolean;
	onClose: () => void;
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
	const kindGroups = INFRASTRUCTURE_KINDS.map((kind) => ({
		kind,
		types: typesForKind(selectableTypes, kind),
	})).filter((group) => group.types.length > 0);
	return (
		<div className="field">
			<label className="field-label" htmlFor="infrastructure-type">
				Type
			</label>
			<select
				id="infrastructure-type"
				className="select-input"
				value={infrastructureType?.infrastructure_type ?? ""}
				onChange={(event) =>
					onChange(
						selectableTypes.find(
							(candidate) =>
								candidate.infrastructure_type === event.target.value,
						),
					)
				}
			>
				{kindGroups.map((group) => (
					<optgroup key={group.kind} label={KIND_LABELS[group.kind]}>
						{group.types.map((candidate) => (
							<option
								key={candidate.infrastructure_type}
								value={candidate.infrastructure_type}
							>
								{candidate.display_name}
							</option>
						))}
					</optgroup>
				))}
			</select>
			{infrastructureType && (
				<>
					<p className="hint">
						{describeVersionRequirement(infrastructureType)}
					</p>
					<a
						className="side-link"
						href={infrastructureType.documentation_url}
						target="_blank"
						rel="noreferrer"
					>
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
	onClose,
}: Omit<InfrastructureConnectionFormProps, "isOpen">) {
	const createConnection = useCreateInfrastructureConnection();
	const updateConnection = useUpdateInfrastructureConnection();
	const selectableTypes = creatableTypes(infrastructureTypes, initialKind);
	const [values, setValues] = useState<InfrastructureFormValues>(() =>
		initialValues(connection, selectableTypes),
	);
	const [error, setError] = useState<string | null>(null);
	const isSaving = createConnection.isPending || updateConnection.isPending;
	const infrastructureType = infrastructureTypes.find(
		(candidate) => candidate.infrastructure_type === values.infrastructureType,
	);
	const needsSecrets =
		infrastructureType?.credential_fields.some(
			(field) => isSecretField(field) && field.required,
		) ?? false;

	const submit = async (event: SyntheticEvent) => {
		event.preventDefault();
		setError(null);
		try {
			if (connection) {
				await updateConnection.mutateAsync({
					connectionId: connection.connection_id,
					changes: updateRequest(values, connection),
				});
			} else {
				const creation = createRequest(values);
				if (creation) await createConnection.mutateAsync(creation);
			}
			onClose();
		} catch (saveError) {
			setError(messageOf(saveError, "The connection could not be saved."));
		}
	};

	return (
		<form
			className="drawer-body"
			noValidate
			onSubmit={(event) => void submit(event)}
		>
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
			{infrastructureType?.credential_fields.map((field) => (
				<CredentialInput
					key={`${values.infrastructureType}-${field.name}`}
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
			{error && <Alert>{error}</Alert>}
			<div className="drawer-actions">
				<DialogPrimitive.Close className="btn btn-quiet">
					Cancel
				</DialogPrimitive.Close>
				<button
					type="submit"
					className="btn btn-primary"
					disabled={isSaving || !values.infrastructureType}
					aria-busy={isSaving || undefined}
				>
					{connection ? (
						<Check size={14} aria-hidden="true" />
					) : (
						<Plus size={14} aria-hidden="true" />
					)}
					{isSaving ? "Saving" : connection ? "Save changes" : "Add connection"}
				</button>
			</div>
		</form>
	);
}

export function InfrastructureConnectionForm({
	isOpen,
	onClose,
	connection,
	...formProps
}: InfrastructureConnectionFormProps) {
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
									`new-${formProps.initialKind ?? "any"}`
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
