import type { NumberRange } from "@/shared/lib/number-range";
import type { DefaultTemperatures } from "./provider-types";

export type TemperatureName = keyof DefaultTemperatures;

export interface TemperatureStep {
	name: TemperatureName;
	label: string;
	hint: string;
}

export const TEMPERATURE_RANGE: NumberRange = {
	minimum: 0,
	maximum: 2,
	step: 0.05,
};

// Mirrors the parameter defaults in rag_sdk/strategies/schemas.py, the values Restore goes back to.
export const BUILT_IN_TEMPERATURES: DefaultTemperatures = {
	answer_temperature: 0.1,
	agent_turn_temperature: 0.1,
	enrichment_temperature: 0.3,
	judge_temperature: 0.1,
};

export const TEMPERATURE_STEPS: readonly TemperatureStep[] = [
	{
		name: "answer_temperature",
		label: "Answer temperature",
		hint: "A low value keeps answers stable between runs, so contenders differ by retrieval.",
	},
	{
		name: "agent_turn_temperature",
		label: "Agent turn temperature",
		hint: "Each turn of the agentic architecture, where the agent picks its next tool.",
	},
	{
		name: "enrichment_temperature",
		label: "Enrichment temperature",
		hint: "Rewriting, decomposition, expansion and hypothetical answers. A higher value gives more varied search queries.",
	},
	{
		name: "judge_temperature",
		label: "Evidence judge temperature",
		hint: "The evidence judge architecture's verdict on each passage.",
	},
];

export type TemperatureRead =
	| { ok: true; value: number }
	| { ok: false; message: string };

const DECIMAL_PATTERN = /^\d+(\.\d+)?$/;

/** Reads a typed temperature, or says which values are allowed. */
export function readTemperature(text: string, label: string): TemperatureRead {
	const trimmedText = text.trim();
	const value = Number(trimmedText);
	const isTemperatureInRange =
		DECIMAL_PATTERN.test(trimmedText) &&
		value >= TEMPERATURE_RANGE.minimum &&
		value <= TEMPERATURE_RANGE.maximum;
	return isTemperatureInRange
		? { ok: true, value }
		: {
				ok: false,
				message: `${label} must be a number from ${TEMPERATURE_RANGE.minimum} to ${TEMPERATURE_RANGE.maximum}.`,
			};
}
