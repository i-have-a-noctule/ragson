import { isOfferedOption, isWithinBounds } from "./parameter-overrides";
import type {
	ParameterSpec,
	ParameterValue,
	StrategyParameterCatalog,
	StrategyParameterOverrides,
} from "./strategy-types";

const PARAMETER_DECIMAL_PLACES = 2;

export type FieldDraft = string | boolean;
export type FieldDrafts = Record<string, FieldDraft>;
export type FieldReading =
	| { ok: true; value: ParameterValue }
	| { ok: false; message: string };
export type FieldReadings = Map<string, FieldReading>;

export const optionLabelOf = (spec: ParameterSpec, optionValue: string) =>
	spec.options.find((option) => option.value === optionValue)?.label ??
	optionValue;

export function formatParameterValue(
	spec: ParameterSpec,
	parameterValue: ParameterValue,
): string {
	if (typeof parameterValue === "boolean") return parameterValue ? "on" : "off";
	if (typeof parameterValue === "string")
		return optionLabelOf(spec, parameterValue);
	return spec.type === "integer"
		? String(parameterValue)
		: String(Number(parameterValue.toFixed(PARAMETER_DECIMAL_PLACES)));
}

export const lowerBoundOf = (spec: ParameterSpec) =>
	spec.minimum ?? spec.exclusive_minimum ?? null;

export function describeBounds(spec: ParameterSpec): string {
	const lowerBound = lowerBoundOf(spec);
	if (lowerBound === null || spec.maximum == null) return "";
	const lowerBoundWord = spec.exclusive_minimum != null ? "above" : "from";
	return `${lowerBoundWord} ${lowerBound} to ${spec.maximum}`;
}

function readChoice(spec: ParameterSpec, draft: string): FieldReading {
	if (isOfferedOption(spec, draft)) return { ok: true, value: draft };
	return { ok: false, message: "Pick one of the listed options." };
}

export function readField(
	spec: ParameterSpec,
	draft: FieldDraft,
): FieldReading {
	if (spec.type === "boolean") return { ok: true, value: Boolean(draft) };
	if (spec.type === "choice") return readChoice(spec, String(draft));
	const typedValue = String(draft).trim() === "" ? Number.NaN : Number(draft);
	if (isWithinBounds(spec, typedValue)) return { ok: true, value: typedValue };
	const wholeNumberNote =
		spec.type === "integer" ? "a whole number " : "a number ";
	return {
		ok: false,
		message: `Enter ${wholeNumberNote}${describeBounds(spec)}.`,
	};
}

export const readFields = (
	catalog: StrategyParameterCatalog,
	drafts: FieldDrafts,
): FieldReadings =>
	new Map(
		catalog.parameters.map((spec) => [
			spec.name,
			readField(spec, drafts[spec.name]),
		]),
	);

function crossFieldMessage(
	spec: ParameterSpec,
	readings: FieldReadings,
	catalog: StrategyParameterCatalog,
): string | null {
	if (!spec.at_least_parameter) return null;
	const ownReading = readings.get(spec.name);
	const floorReading = readings.get(spec.at_least_parameter);
	const floorSpec = catalog.parameters.find(
		(candidate) => candidate.name === spec.at_least_parameter,
	);
	if (!ownReading?.ok || !floorReading?.ok || !floorSpec) return null;
	const value = Number(ownReading.value);
	const floor = Number(floorReading.value);
	const isBelowFloor = value < floor && !isOffValue(spec, value);
	return isBelowFloor ? atLeastMessage(spec, floorSpec.title, floor) : null;
}

/** A minimum of 0 makes 0 the off value (as passage diversity and the list depths), which no floor applies to. */
export const isOffValue = (spec: ParameterSpec, value: number): boolean =>
	value === 0 && spec.minimum === 0;

export const atLeastMessage = (
	spec: ParameterSpec,
	floorTitle: string,
	floor: number,
): string =>
	spec.minimum === 0
		? `Must be 0 or at least ${floorTitle.toLowerCase()} (${floor}).`
		: `Must be at least ${floorTitle.toLowerCase()} (${floor}).`;

export function draftsFor(
	catalog: StrategyParameterCatalog,
	overrides: StrategyParameterOverrides,
): FieldDrafts {
	return Object.fromEntries(
		catalog.parameters.map((spec) => {
			const effectiveValue =
				overrides[catalog.strategy]?.[spec.name] ?? spec.default;
			return [
				spec.name,
				typeof effectiveValue === "boolean"
					? effectiveValue
					: String(effectiveValue),
			];
		}),
	);
}

export function fieldErrors(
	catalog: StrategyParameterCatalog,
	readings: FieldReadings,
): Record<string, string> {
	const errors: Record<string, string> = {};
	for (const spec of catalog.parameters) {
		const reading = readings.get(spec.name);
		const message =
			reading && !reading.ok
				? reading.message
				: crossFieldMessage(spec, readings, catalog);
		if (message) errors[spec.name] = message;
	}
	return errors;
}

export function changedValues(
	catalog: StrategyParameterCatalog,
	readings: FieldReadings,
): Record<string, ParameterValue> {
	const changed: Record<string, ParameterValue> = {};
	for (const spec of catalog.parameters) {
		const reading = readings.get(spec.name);
		if (reading?.ok && reading.value !== spec.default) {
			changed[spec.name] = reading.value;
		}
	}
	return changed;
}
