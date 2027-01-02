import { type SyntheticEvent, useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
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
	useCreateProviderConnection,
	useTestDraftProviderConnection,
	useUpdateProviderConnection,
} from "../api/provider-mutations";
import { isModelField, modelRowsProblem } from "../model/compatible-models";
import {
	type ConnectionFormValues,
	createRequest,
	draftTestRequest,
	initialValues,
	isSecretField,
	updateRequest,
	withCapability,
	withClearedSecret,
	withSecret,
} from "../model/connection-form";
import { CAPABILITY_LABELS } from "../model/provider-roles";
import type {
	ConnectionStatus,
	ProviderCapability,
	ProviderConnectionView,
	ProviderType,
	ProviderTypeView,
} from "../model/provider-types";
import { CompatibleModelsEditor } from "./CompatibleModelsEditor";
import { ConnectionCheckList } from "./ConnectionCheckList";
import { CredentialInput } from "./CredentialInput";
import { StatusBadge } from "./StatusBadge";
import { SubscriptionRule } from "./SubscriptionRule";

const DISPLAY_NAME_MAX_LENGTH = 80;
const NO_CAPABILITY_ERROR = "Keep at least one capability.";
const NO_PROVIDER_ERROR = "Pick a provider.";

interface ConnectionFormProps {
	providerTypes: ProviderTypeView[];
	/** The connection to edit, or null to add one of initialProviderType. */
	connection: ProviderConnectionView | null;
	initialProviderType: ProviderType | null;
	secretsStorageAvailable: boolean;
	/** A line above the heading, such as "Step 2 of 4" in the guided setup. */
	stepHeading?: string;
	cancelLabel?: string;
	onCancel: () => void;
	onSaved: (connection: ProviderConnectionView) => void;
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

/** The body of the add and edit connection screens. */
export function ConnectionForm({
	providerTypes,
	connection,
	initialProviderType,
	secretsStorageAvailable,
	stepHeading,
	cancelLabel = "Cancel",
	onCancel,
	onSaved,
}: ConnectionFormProps) {
	const createConnection = useCreateProviderConnection();
	const updateConnection = useUpdateProviderConnection();
	const testDraft = useTestDraftProviderConnection();
	const [values, setFormValues] = useState<ConnectionFormValues>(() =>
		initialValues(connection, providerTypes, initialProviderType),
	);
	const [error, setError] = useState<string | null>(null);
	const [showsModelsProblem, setShowsModelsProblem] = useState(false);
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

	const inputFields =
		providerType?.credential_fields.filter((field) => !isModelField(field)) ??
		[];
	const modelsProblem = showsModelsProblem
		? modelRowsProblem(values.modelRows)
		: null;
	/** False when a problem stops the save or the test; the form then shows it. */
	const canSend = () => {
		if (values.capabilities.size === 0) {
			setError(NO_CAPABILITY_ERROR);
			return false;
		}
		setShowsModelsProblem(true);
		return modelRowsProblem(values.modelRows) === null;
	};

	const submit = async (event: SyntheticEvent) => {
		event.preventDefault();
		if (!canSend()) return;
		const creation = connection ? null : createRequest(values);
		if (!connection && !creation) {
			setError(NO_PROVIDER_ERROR);
			return;
		}
		setError(null);
		try {
			if (connection) {
				onSaved(
					await updateConnection.mutateAsync({
						connectionId: connection.connection_id,
						changes: updateRequest(values, connection),
					}),
				);
			} else if (creation) {
				onSaved(await createConnection.mutateAsync(creation));
			}
		} catch (saveError) {
			setError(messageOf(saveError, "The connection could not be saved."));
		}
	};

	const runTest = async () => {
		if (!canSend()) return;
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
					<div className="form-step-heading">
						{stepHeading && (
							<span className="form-step-number">{stepHeading}</span>
						)}
						<h2 className="panel-title" id="connection-form-title">
							<PlugIcon className="title-icon" aria-hidden="true" />
							{connection
								? "Change the connection"
								: `Connect ${providerType?.display_name ?? "a provider"}`}
						</h2>
					</div>
				}
				actions={
					<>
						<Button type="button" variant="quiet" onClick={onCancel}>
							{cancelLabel}
						</Button>
						{connection && !providerType?.signs_in_with_browser && (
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
						)}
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
			{!connection && providerType && (
				<p className="hint">
					Ragson keeps the key on its server. To create one, read the{" "}
					<a
						href={providerType.documentation_url}
						target="_blank"
						rel="noreferrer"
					>
						{providerType.display_name} documentation
						<ExternalLinkIcon size={12} aria-hidden="true" />
					</a>
				</p>
			)}
			{!connection && providerType?.subscription && (
				<>
					<SubscriptionRule subscription={providerType.subscription} />
					{providerType.subscription.overage_note && (
						<p className="hint">{providerType.subscription.overage_note}</p>
					)}
				</>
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
			{inputFields.map((field) => (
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
			{values.modelUses.length > 0 && (
				<CompatibleModelsEditor
					rows={values.modelRows}
					uses={values.modelUses}
					problem={modelsProblem}
					onChange={(modelRows) => setValues({ ...values, modelRows })}
				/>
			)}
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
