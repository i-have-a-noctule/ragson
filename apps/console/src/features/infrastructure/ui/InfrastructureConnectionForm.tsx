import { type SyntheticEvent, useState } from "react";
import { CredentialInput, isSecretField } from "@/features/providers";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { BrandLogo } from "@/shared/ui/BrandLogo";
import { Button } from "@/shared/ui/button";
import {
	CheckIcon,
	ExternalLinkIcon,
	PlusIcon,
	ServerIcon,
	TagIcon,
} from "@/shared/ui/icons";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { StepBar } from "@/shared/ui/StepBar";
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
import { STORAGE_LOGOS } from "../model/storage-logos";

const DISPLAY_NAME_MAX_LENGTH = 80;

interface InfrastructureConnectionFormProps {
	infrastructureTypes: InfrastructureTypeView[];
	connection: InfrastructureConnectionView | null;
	initialKind: InfrastructureKind | null;
	secretsStorageAvailable: boolean;
	onDone: () => void;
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
			<Label htmlFor="infrastructure-type" icon={ServerIcon}>
				Type
			</Label>
			<Select
				value={infrastructureType?.infrastructure_type ?? ""}
				onValueChange={(infrastructureTypeName) =>
					onChange(
						selectableTypes.find(
							(candidate) =>
								candidate.infrastructure_type === infrastructureTypeName,
						),
					)
				}
			>
				<SelectTrigger id="infrastructure-type">
					<SelectValue placeholder="Pick a type" />
				</SelectTrigger>
				<SelectContent>
					{kindGroups.map((group) => (
						<SelectGroup key={group.kind}>
							<SelectLabel>{KIND_LABELS[group.kind]}</SelectLabel>
							{group.types.map((candidate) => (
								<SelectItem
									key={candidate.infrastructure_type}
									value={candidate.infrastructure_type}
								>
									<BrandLogo
										logo={STORAGE_LOGOS[candidate.infrastructure_type]}
									/>
									{candidate.display_name}
								</SelectItem>
							))}
						</SelectGroup>
					))}
				</SelectContent>
			</Select>
			{infrastructureType && (
				<>
					<p className="hint">
						{describeVersionRequirement(infrastructureType)}
					</p>
					<Button asChild variant="text" className="field-link">
						<a
							href={infrastructureType.documentation_url}
							target="_blank"
							rel="noreferrer"
						>
							{infrastructureType.display_name} documentation
							<ExternalLinkIcon size={14} aria-hidden="true" />
						</a>
					</Button>
				</>
			)}
		</div>
	);
}

/** The body of the add and edit store connection screens. */
export function InfrastructureConnectionForm({
	infrastructureTypes,
	connection,
	initialKind,
	secretsStorageAvailable,
	onDone,
}: InfrastructureConnectionFormProps) {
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
			onDone();
		} catch (saveError) {
			setError(messageOf(saveError, "The connection could not be saved."));
		}
	};

	return (
		<form
			className="record-form"
			noValidate
			aria-labelledby="store-connection-form-title"
			onSubmit={(event) => void submit(event)}
		>
			<StepBar
				heading={
					<h2 className="panel-title" id="store-connection-form-title">
						<ServerIcon className="title-icon" aria-hidden="true" />
						{connection ? "Change the connection" : "Connect a store"}
					</h2>
				}
				actions={
					<>
						<Button type="button" variant="quiet" onClick={onDone}>
							Cancel
						</Button>
						<Button
							type="submit"
							variant="primary"
							disabled={isSaving || !values.infrastructureType}
							aria-busy={isSaving || undefined}
						>
							{connection ? (
								<CheckIcon size={14} aria-hidden="true" />
							) : (
								<PlusIcon size={14} aria-hidden="true" />
							)}
							{isSaving
								? "Saving"
								: connection
									? "Save changes"
									: "Add connection"}
						</Button>
					</>
				}
			/>
			{error && <Alert>{error}</Alert>}
			{!connection && (
				<TypeField
					selectableTypes={selectableTypes}
					infrastructureType={infrastructureType}
					onChange={(nextType) => setValues(valuesForType(nextType))}
				/>
			)}
			<div className="field">
				<Label htmlFor="infrastructure-connection-name" icon={TagIcon}>
					Connection name
				</Label>
				<Input
					id="infrastructure-connection-name"
					value={values.displayName}
					maxLength={DISPLAY_NAME_MAX_LENGTH}
					required
					aria-describedby="infrastructure-connection-name-hint"
					onChange={(event) =>
						setValues({ ...values, displayName: event.target.value })
					}
				/>
				<p className="hint" id="infrastructure-connection-name-hint">
					Shows on Storage and in every store picker, for example Qdrant
					(local).
				</p>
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
		</form>
	);
}
