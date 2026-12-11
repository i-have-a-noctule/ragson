import { useQuery } from "@tanstack/react-query";
import { Check, Thermometer } from "lucide-react";
import { useState } from "react";

import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { Loader } from "@/shared/ui/Loader";
import { Section } from "@/shared/ui/Section";
import { NumberSetting } from "@/shared/ui/SettingCard";
import { useUpdateDefaultTemperatures } from "../api/provider-mutations";
import { defaultTemperaturesQueryOptions } from "../api/provider-queries";
import {
	BUILT_IN_TEMPERATURES,
	readTemperature,
	TEMPERATURE_RANGE,
	TEMPERATURE_STEPS,
	type TemperatureName,
} from "../model/default-temperatures";
import type { DefaultTemperatures } from "../model/provider-types";

type TemperatureDrafts = Partial<Record<TemperatureName, string>>;

function TemperatureSettings({ saved }: { saved: DefaultTemperatures }) {
	const updateTemperatures = useUpdateDefaultTemperatures();
	const [drafts, setDrafts] = useState<TemperatureDrafts>({});
	const reads = TEMPERATURE_STEPS.map((step) => {
		const draft = drafts[step.name] ?? String(saved[step.name]);
		return { step, draft, read: readTemperature(draft, step.label) };
	});
	const edited = { ...saved };
	for (const { step, read } of reads) {
		if (read.ok) edited[step.name] = read.value;
	}
	const isEveryValueValid = reads.every(({ read }) => read.ok);
	const hasChanges = TEMPERATURE_STEPS.some(
		(step) => edited[step.name] !== saved[step.name],
	);
	const canSave =
		isEveryValueValid && hasChanges && !updateTemperatures.isPending;
	const setDraft = (name: TemperatureName, draft: string) =>
		setDrafts((current) => ({ ...current, [name]: draft }));
	const save = async () => {
		await updateTemperatures.mutateAsync(edited);
		setDrafts({});
	};
	return (
		<>
			{reads.map(({ step, draft, read }) => (
				<NumberSetting
					key={step.name}
					id={`default-${step.name}`}
					title={step.label}
					hint={step.hint}
					recommendation={`From ${TEMPERATURE_RANGE.minimum} to ${TEMPERATURE_RANGE.maximum}`}
					defaultText={String(BUILT_IN_TEMPERATURES[step.name])}
					draft={draft}
					value={read.ok ? read.value : BUILT_IN_TEMPERATURES[step.name]}
					defaultValue={BUILT_IN_TEMPERATURES[step.name]}
					range={TEMPERATURE_RANGE}
					invalid={!read.ok}
					error={read.ok ? undefined : read.message}
					isChanged={
						!read.ok || read.value !== BUILT_IN_TEMPERATURES[step.name]
					}
					onDraftChange={(nextDraft) => setDraft(step.name, nextDraft)}
					onRestore={() =>
						setDraft(step.name, String(BUILT_IN_TEMPERATURES[step.name]))
					}
				/>
			))}
			<div className="model-calls-actions">
				<Button
					type="button"
					variant="secondary"
					disabled={!canSave}
					aria-busy={updateTemperatures.isPending || undefined}
					onClick={() => void save()}
				>
					<Check size={14} aria-hidden="true" />
					{updateTemperatures.isPending ? "Saving" : "Save temperatures"}
				</Button>
			</div>
			{updateTemperatures.isError && (
				<Alert>
					{messageOf(
						updateTemperatures.error,
						"The temperatures could not be saved.",
					)}
				</Alert>
			)}
		</>
	);
}

/** The temperature of each model step that a contender does not set itself. */
export function DefaultTemperaturesSection() {
	const temperatures = useQuery(defaultTemperaturesQueryOptions());
	return (
		<Section
			icon={Thermometer}
			title="Default temperatures"
			titleId="default-temperatures-title"
		>
			<p className="hint">
				New contenders start from these values, and each contender can change
				them under its stages. A model that refuses a temperature uses its own
				default.
			</p>
			{temperatures.isPending && (
				<Loader size="block" label="Loading the default temperatures" />
			)}
			{temperatures.isError && (
				<Alert>
					{messageOf(
						temperatures.error,
						"Could not load the default temperatures.",
					)}
				</Alert>
			)}
			{temperatures.isSuccess && (
				<TemperatureSettings saved={temperatures.data} />
			)}
		</Section>
	);
}
