import { useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import {
	ActivityIcon,
	CheckIcon,
	CircleCheckIcon,
	RotateCcwIcon,
} from "@/shared/ui/icons";
import { StepBar } from "@/shared/ui/StepBar";
import {
	useTestProviderConnection,
	useUpdateRoleDefault,
} from "../api/provider-mutations";
import type { ProvidersState } from "../api/provider-queries";
import {
	type ChosenDefault,
	chosenDefaults,
	rolesServedBy,
	setupStepHeading,
} from "../model/connection-setup";
import {
	checkOfModel,
	failedChoices,
	modelsByCapability,
	untestedChoices,
} from "../model/default-model-tests";
import { describeCurrentDefault } from "../model/model-catalog";
import { ROLE_CAPABILITY } from "../model/provider-roles";
import type { ProviderConnectionView } from "../model/provider-types";
import {
	OPTIONAL_ROLES,
	ROLE_SUMMARIES,
	ROLE_TITLES,
	type RoleTab,
} from "../model/role-tabs";
import { ModelCheckResult } from "./ModelCheckResult";
import { ModelCombobox } from "./ModelCombobox";
import { StatusBadge } from "./StatusBadge";

type ReadyProvidersState = Extract<ProvidersState, { status: "ready" }>;

function saveLabel(
	choiceCount: number,
	isSaving: boolean,
	hasFailedChoice: boolean,
) {
	if (isSaving) return "Saving";
	if (hasFailedChoice) return "Save anyway";
	return choiceCount > 1 ? `Save ${choiceCount} defaults` : "Save default";
}

function testLabel(choiceCount: number, isTesting: boolean) {
	if (isTesting) return "Testing";
	return choiceCount > 1 ? `Test ${choiceCount} models` : "Test model";
}

interface DefaultModelsStepProps {
	state: ReadyProvidersState;
	connection: ProviderConnectionView;
	onSkip: () => void;
	onSaved: (roles: RoleTab[]) => void;
}

/** Step 3 of the guided setup: optional. A role left empty keeps its current default. */
export function DefaultModelsStep({
	state,
	connection,
	onSkip,
	onSaved,
}: DefaultModelsStepProps) {
	const updateRoleDefault = useUpdateRoleDefault();
	const testConnection = useTestProviderConnection();
	const [drafts, setDrafts] = useState<Partial<Record<RoleTab, string>>>({});
	const [error, setError] = useState<string | null>(null);
	const [isSaving, setIsSaving] = useState(false);
	const changes = chosenDefaults(connection.connection_id, drafts);
	const supportsLiveListing =
		state.catalog.types.find(
			(providerType) => providerType.provider_type === connection.provider_type,
		)?.supports_live_model_listing ?? false;
	const setDraft = (role: RoleTab, model: string) =>
		setDrafts((current) => ({ ...current, [role]: model }));

	const checks = connection.status.checks;
	const hasFailedChoice = failedChoices(changes, checks).length > 0;
	const isBusy = isSaving || testConnection.isPending;

	const testModels = (choices: readonly ChosenDefault[]) =>
		testConnection.mutateAsync({
			connectionId: connection.connection_id,
			models: modelsByCapability(choices),
		});

	const test = async () => {
		setError(null);
		try {
			await testModels(changes);
		} catch (testError) {
			setError(messageOf(testError, "The test could not run."));
		}
	};

	const save = async () => {
		setError(null);
		setIsSaving(true);
		const saved: RoleTab[] = [];
		try {
			const untested = untestedChoices(changes, checks);
			if (untested.length > 0) {
				const status = await testModels(untested);
				if (failedChoices(untested, status.checks).length > 0) return;
			}
			for (const { role, selection } of changes) {
				await updateRoleDefault.mutateAsync({ role, selection });
				saved.push(role);
			}
			onSaved(saved);
		} catch (saveError) {
			const savedText = saved.length
				? ` ${saved.map((role) => ROLE_TITLES[role]).join(", ")} saved.`
				: "";
			setError(
				`${messageOf(saveError, "The default could not be saved.")}${savedText}`,
			);
		} finally {
			setIsSaving(false);
		}
	};

	return (
		<section className="record-form" aria-labelledby="setup-models-title">
			<StepBar
				heading={
					<div className="form-step-heading">
						<span className="form-step-number">
							{setupStepHeading("models")} · Optional
						</span>
						<h2 className="panel-title" id="setup-models-title">
							<CircleCheckIcon className="title-icon" aria-hidden="true" />
							Choose default models
						</h2>
					</div>
				}
				actions={
					<>
						<Button
							type="button"
							variant="quiet"
							disabled={isBusy}
							onClick={onSkip}
						>
							Skip for now
						</Button>
						<Button
							type="button"
							variant="secondary"
							disabled={changes.length === 0 || isBusy}
							aria-busy={testConnection.isPending || undefined}
							onClick={() => void test()}
						>
							<ActivityIcon size={14} aria-hidden="true" />
							{testLabel(changes.length, testConnection.isPending)}
						</Button>
						<Button
							type="button"
							variant="primary"
							disabled={changes.length === 0 || isBusy}
							aria-busy={isSaving || undefined}
							onClick={() => void save()}
						>
							<CheckIcon size={14} aria-hidden="true" />
							{saveLabel(changes.length, isSaving, hasFailedChoice)}
						</Button>
					</>
				}
			/>
			<p className="setup-connected">
				<span>{connection.display_name} is added.</span>
				<StatusBadge state={connection.status.state} />
			</p>
			<p className="hint">
				You can stop here. Experiments keep their current default models until
				you pick a new one below, or later on Models. A test makes one small
				paid call for each model, and Save tests any choice you did not test.
			</p>
			{error && <Alert>{error}</Alert>}
			<ul className="setup-roles">
				{rolesServedBy(connection).map((role) => {
					const check = checkOfModel(
						ROLE_CAPABILITY[role],
						drafts[role],
						checks,
					);
					return (
						<li key={role} className="setup-role">
							<div className="setup-role-text">
								<span className="setup-role-name">
									{ROLE_TITLES[role]}
									{OPTIONAL_ROLES.has(role) && (
										<span className="tag">Optional</span>
									)}
								</span>
								<span className="hint">{ROLE_SUMMARIES[role]}</span>
								<span className="setup-role-current">
									Now:{" "}
									{describeCurrentDefault(
										role,
										state.defaults,
										state.connections,
									)}
								</span>
							</div>
							<div className="setup-role-pick">
								<ModelCombobox
									label={`${ROLE_TITLES[role]} model`}
									connectionId={connection.connection_id}
									capability={ROLE_CAPABILITY[role]}
									value={drafts[role] ?? ""}
									placeholder="Keep the current default"
									supportsLiveListing={supportsLiveListing}
									onChange={(model) => setDraft(role, model)}
								/>
								{role === "embedding" && drafts.embedding && (
									<p className="hint">
										Indexes keep the model they were built with. Build a new
										index to search with this model.
									</p>
								)}
								{check && (
									<div className="setup-role-check">
										<ModelCheckResult check={check} />
									</div>
								)}
								{drafts[role] && (
									<Button
										type="button"
										variant="text"
										onClick={() => setDraft(role, "")}
									>
										<RotateCcwIcon size={14} aria-hidden="true" />
										Keep the current default
									</Button>
								)}
							</div>
						</li>
					);
				})}
			</ul>
		</section>
	);
}
