import { useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { CheckIcon, CircleCheckIcon, RotateCcwIcon } from "@/shared/ui/icons";
import { StepBar } from "@/shared/ui/StepBar";
import { useUpdateRoleDefault } from "../api/provider-mutations";
import type { ProvidersState } from "../api/provider-queries";
import {
	chosenDefaults,
	rolesServedBy,
	setupStepHeading,
} from "../model/connection-setup";
import { describeCurrentDefault } from "../model/model-catalog";
import { ROLE_CAPABILITY } from "../model/provider-roles";
import type { ProviderConnectionView } from "../model/provider-types";
import {
	OPTIONAL_ROLES,
	ROLE_SUMMARIES,
	ROLE_TITLES,
	type RoleTab,
} from "../model/role-tabs";
import { ModelCombobox } from "./ModelCombobox";
import { StatusBadge } from "./StatusBadge";

type ReadyProvidersState = Extract<ProvidersState, { status: "ready" }>;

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

	const save = async () => {
		setError(null);
		setIsSaving(true);
		const saved: RoleTab[] = [];
		try {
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
							disabled={isSaving}
							onClick={onSkip}
						>
							Skip for now
						</Button>
						<Button
							type="button"
							variant="primary"
							disabled={changes.length === 0 || isSaving}
							aria-busy={isSaving || undefined}
							onClick={() => void save()}
						>
							<CheckIcon size={14} aria-hidden="true" />
							{isSaving
								? "Saving"
								: changes.length > 1
									? `Save ${changes.length} defaults`
									: "Save default"}
						</Button>
					</>
				}
			/>
			<p className="setup-connected">
				<span>{connection.display_name} is connected.</span>
				<StatusBadge state={connection.status.state} />
			</p>
			<p className="hint">
				You can stop here. Experiments keep their current default models until
				you pick a new one below, or later on Models.
			</p>
			{error && <Alert>{error}</Alert>}
			<ul className="setup-roles">
				{rolesServedBy(connection).map((role) => (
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
									Indexes keep the model they were built with. Build a new index
									to search with this model.
								</p>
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
				))}
			</ul>
		</section>
	);
}
