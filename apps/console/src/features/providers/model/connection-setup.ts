import { ROLE_CAPABILITY } from "./provider-roles";
import type {
	ProviderConnectionView,
	ProviderSelection,
	ProviderType,
} from "./provider-types";
import { ROLE_TABS, ROLE_TITLES, type RoleTab } from "./role-tabs";

export const SETUP_STEPS = ["provider", "connect", "models", "done"] as const;
export type SetupStepId = (typeof SETUP_STEPS)[number];

const SETUP_STEP_LABELS: Record<SetupStepId, string> = {
	provider: "Provider",
	connect: "Connect",
	models: "Default models",
	done: "Done",
};

export type SetupStepState = "done" | "current" | "upcoming" | "skipped";

export interface SetupStepView {
	id: SetupStepId;
	number: number;
	label: string;
	state: SetupStepState;
	summary: string;
}

export interface SetupProgress {
	current: SetupStepId;
	providerName: string | null;
	connectionName: string | null;
	/** Null while the default models step is not finished; an empty list when it was skipped. */
	savedDefaults: readonly RoleTab[] | null;
}

/** A sign-in leaves the console and returns to it, so the setup continues after the step it left. */
export function firstSetupStep(
	providerType: ProviderType | null,
	signedInConnection: ProviderConnectionView | null,
): SetupStepId {
	if (signedInConnection) return "models";
	return providerType ? "connect" : "provider";
}

export const setupStepNumber = (step: SetupStepId) =>
	SETUP_STEPS.indexOf(step) + 1;

export const setupStepHeading = (step: SetupStepId) =>
	`Step ${setupStepNumber(step)} of ${SETUP_STEPS.length}`;

function summaryOf(step: SetupStepId, progress: SetupProgress): string {
	switch (step) {
		case "provider":
			return progress.providerName ?? "Not chosen yet";
		case "connect":
			return progress.connectionName ?? "Not connected yet";
		case "models":
			if (progress.savedDefaults === null) return "Optional";
			if (progress.savedDefaults.length === 0) return "Skipped";
			return progress.savedDefaults.map((role) => ROLE_TITLES[role]).join(", ");
		case "done":
			return "Ready for experiments";
	}
}

export function setupSteps(progress: SetupProgress): SetupStepView[] {
	const currentPosition = SETUP_STEPS.indexOf(progress.current);
	return SETUP_STEPS.map((id, position) => {
		const isSkipped = id === "models" && progress.savedDefaults?.length === 0;
		const state: SetupStepState =
			position === currentPosition
				? "current"
				: position > currentPosition
					? "upcoming"
					: isSkipped
						? "skipped"
						: "done";
		return {
			id,
			number: position + 1,
			label: SETUP_STEP_LABELS[id],
			state,
			summary: summaryOf(id, progress),
		};
	});
}

/** The default model roles a new connection can serve, from the capabilities it keeps. */
export const rolesServedBy = (connection: ProviderConnectionView): RoleTab[] =>
	ROLE_TABS.filter((role) =>
		connection.enabled_capabilities.includes(ROLE_CAPABILITY[role]),
	);

export interface ChosenDefault {
	role: RoleTab;
	selection: ProviderSelection;
}

/** The roles the user gave a model; a role left empty keeps its current default. */
export function chosenDefaults(
	connectionId: string,
	drafts: Partial<Record<RoleTab, string>>,
): ChosenDefault[] {
	return ROLE_TABS.flatMap((role) => {
		const model = drafts[role]?.trim();
		return model
			? [{ role, selection: { connection_id: connectionId, model } }]
			: [];
	});
}
