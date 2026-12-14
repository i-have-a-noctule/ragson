import { type SyntheticEvent, useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { BrandLogo } from "@/shared/ui/BrandLogo";
import { Button } from "@/shared/ui/button";
import {
	ActivityIcon,
	CheckIcon,
	ExternalLinkIcon,
	PlugIcon,
	PlusIcon,
	ShieldCheckIcon,
	TagIcon,
} from "@/shared/ui/icons";
import { Input } from "@/shared/ui/input";
import { Loader } from "@/shared/ui/Loader";
import { Label } from "@/shared/ui/label";
import { Section } from "@/shared/ui/Section";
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
	useCreateProviderConnection,
	useTestDraftProviderConnection,
	useUpdateProviderConnection,
} from "../api/provider-mutations";
import {
	type ConnectionFormValues,
	createRequest,
	draftTestRequest,
	groupedProviderTypes,
	initialValues,
	isSecretField,
	updateRequest,
	valuesForProviderType,
	withCapability,
	withClearedSecret,
	withSecret,
} from "../model/connection-form";
import { PROVIDER_LOGOS } from "../model/provider-logos";
import { CAPABILITY_LABELS } from "../model/provider-roles";
import type {
	ConnectionStatus,
	ProviderCapability,
	ProviderConnectionView,
	ProviderType,
	ProviderTypeView,
} from "../model/provider-types";
import { ConnectionCheckList } from "./ConnectionCheckList";
import { CredentialInput } from "./CredentialInput";
import { StatusBadge } from "./StatusBadge";

const DISPLAY_NAME_MAX_LENGTH = 80;
const NO_CAPABILITY_ERROR = "Keep at least one capability.";
const NO_PROVIDER_ERROR = "Pick a provider.";

interface ConnectionFormProps {
	providerTypes: ProviderTypeView[];
	connection: ProviderConnectionView | null;
	initialProviderType: ProviderType | null;
	connectedProviderTypes: ReadonlySet<ProviderType>;
	secretsStorageAvailable: boolean;
	onDone: () => void;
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
			<legend className="field-label">
				<ShieldCheckIcon className="field-label-icon" aria-hidden="true" />
				Capabilities
			</legend>
			<div className="capability-checks">
				{providerType.capabilities.map((capability) => (
					<label key={capability} className="check-row">
						<input
							type="checkbox"
							checked={selected.has(capability)}
							onChange={(event) => onToggle(capability, event.target.checked)}
						/>
						<span className="check-box" aria-hidden="true">
							<CheckIcon strokeWidth={3} />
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
			<Label htmlFor="provider-type" icon={PlugIcon}>
				Provider
			</Label>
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
									<BrandLogo logo={PROVIDER_LOGOS[candidate.provider_type]} />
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
				<Button asChild variant="text" className="field-link">
					<a
						href={providerType.documentation_url}
						target="_blank"
						rel="noreferrer"
					>
						{providerType.display_name} documentation
						<ExternalLinkIcon size={14} aria-hidden="true" />
					</a>
				</Button>
			)}
		</div>
	);
}

/** The body of the add and edit connection screens. */
export function ConnectionForm({
	providerTypes,
	connection,
	initialProviderType,
	connectedProviderTypes,
	secretsStorageAvailable,
	onDone,
}: ConnectionFormProps) {
	const createConnection = useCreateProviderConnection();
	const updateConnection = useUpdateProviderConnection();
	const testDraft = useTestDraftProviderConnection();
	const [values, setFormValues] = useState<ConnectionFormValues>(() =>
		initialValues(connection, providerTypes, initialProviderType),
	);
	const [error, setError] = useState<string | null>(null);
	const [testStatus, setTestStatus] = useState<ConnectionStatus | null>(null);
	const isTesting = testDraft.isPending;
	const setValues = (nextValues: ConnectionFormValues) => {
		setFormValues(nextValues);
		setTestStatus(null);
	};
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
			onDone();
		} catch (saveError) {
			setError(messageOf(saveError, "The connection could not be saved."));
		}
	};

	const runTest = async () => {
		if (values.capabilities.size === 0) {
			setError(NO_CAPABILITY_ERROR);
			return;
		}
		const request = draftTestRequest(values, connection);
		if (!request) {
			setError(NO_PROVIDER_ERROR);
			return;
		}
		setError(null);
		setTestStatus(null);
		try {
			setTestStatus(await testDraft.mutateAsync(request));
		} catch (testError) {
			setError(messageOf(testError, "The test could not run."));
		}
	};

	return (
		<form
			className="record-form"
			noValidate
			aria-labelledby="connection-form-title"
			onSubmit={(event) => void submit(event)}
		>
			<StepBar
				heading={
					<h2 className="panel-title" id="connection-form-title">
						<PlugIcon className="title-icon" aria-hidden="true" />
						{connection ? "Change the connection" : "Connect a provider"}
					</h2>
				}
				actions={
					<>
						<Button type="button" variant="quiet" onClick={onDone}>
							Cancel
						</Button>
						<Button
							type="button"
							variant="secondary"
							disabled={isTesting || isSaving}
							aria-busy={isTesting || undefined}
							onClick={() => void runTest()}
						>
							<ActivityIcon size={14} aria-hidden="true" />
							{isTesting ? "Testing" : "Test connection"}
						</Button>
						<Button
							type="submit"
							variant="primary"
							disabled={isSaving}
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
				<Label htmlFor="connection-name" icon={TagIcon}>
					Connection name
				</Label>
				<Input
					id="connection-name"
					value={values.displayName}
					maxLength={DISPLAY_NAME_MAX_LENGTH}
					required
					aria-describedby="connection-name-hint"
					onChange={(event) =>
						setValues({ ...values, displayName: event.target.value })
					}
				/>
				<p className="hint" id="connection-name-hint">
					Shows on Models and in every model picker, for example OpenAI (work).
				</p>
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
			{(isTesting || testStatus) && (
				<Section
					icon={ActivityIcon}
					title="Test result"
					titleId="connection-test-title"
					aside={testStatus && <StatusBadge state={testStatus.state} />}
				>
					{isTesting && <Loader size="block" label="Asking the model" />}
					{testStatus && (
						<ConnectionCheckList
							capabilities={[...values.capabilities]}
							checks={testStatus.checks}
						/>
					)}
				</Section>
			)}
		</form>
	);
}
