import type { ChosenDefault } from "./connection-setup";
import { ROLE_CAPABILITY } from "./provider-roles";
import type { ConnectionCheck, ProviderCapability } from "./provider-types";

/** The stored check of this exact model; a check of another model says nothing about it. */
export const checkOfModel = (
	capability: ProviderCapability,
	model: string | undefined,
	checks: readonly ConnectionCheck[],
): ConnectionCheck | undefined =>
	checks.find(
		(check) => check.check_name === capability && check.model === model?.trim(),
	);

const checkOfChoice = (
	{ role, selection }: ChosenDefault,
	checks: readonly ConnectionCheck[],
) => checkOfModel(ROLE_CAPABILITY[role], selection.model, checks);

export const modelsByCapability = (
	choices: readonly ChosenDefault[],
): Partial<Record<ProviderCapability, string>> =>
	Object.fromEntries(
		choices.map(({ role, selection }) => [
			ROLE_CAPABILITY[role],
			selection.model,
		]),
	);

export const untestedChoices = (
	choices: readonly ChosenDefault[],
	checks: readonly ConnectionCheck[],
): ChosenDefault[] =>
	choices.filter((choice) => checkOfChoice(choice, checks) === undefined);

export const failedChoices = (
	choices: readonly ChosenDefault[],
	checks: readonly ConnectionCheck[],
): ChosenDefault[] =>
	choices.filter(
		(choice) => checkOfChoice(choice, checks)?.succeeded === false,
	);
