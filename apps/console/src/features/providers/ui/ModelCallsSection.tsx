import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { readWholeNumber } from "@/shared/lib/number-range";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { CheckIcon, Settings2Icon } from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { Section } from "@/shared/ui/Section";
import { NumberSetting } from "@/shared/ui/SettingRow";
import { useUpdateModelCallSettings } from "../api/provider-mutations";
import { modelCallSettingsQueryOptions } from "../api/provider-queries";
import type { ModelCallSettings } from "../model/provider-types";

const ATTEMPTS_LABEL = "Attempts per model call";
const MINIMUM_ATTEMPTS = 1;

function AttemptsSetting({ settings }: { settings: ModelCallSettings }) {
	const updateSettings = useUpdateModelCallSettings();
	const [draftText, setDraftText] = useState<string | null>(null);
	const savedText = String(settings.attempts_per_call);
	const draft = draftText ?? savedText;
	const range = {
		minimum: MINIMUM_ATTEMPTS,
		maximum: settings.maximum_attempts_per_call,
		step: 1,
	};
	const attempts = readWholeNumber(draft, range, ATTEMPTS_LABEL);
	const canSave =
		attempts.ok &&
		attempts.value !== settings.attempts_per_call &&
		!updateSettings.isPending;
	const save = async () => {
		if (!attempts.ok) return;
		await updateSettings.mutateAsync(attempts.value);
		setDraftText(null);
	};
	return (
		<>
			<NumberSetting
				id="model-call-attempts"
				title={ATTEMPTS_LABEL}
				hint="1 means no retry. Rate limits wait up to 30 s between attempts. New experiments start from this value."
				recommendation={`From ${MINIMUM_ATTEMPTS} to ${settings.maximum_attempts_per_call}`}
				defaultText={String(settings.default_attempts_per_call)}
				draft={draft}
				value={
					attempts.ok ? attempts.value : settings.default_attempts_per_call
				}
				defaultValue={settings.default_attempts_per_call}
				range={range}
				invalid={!attempts.ok}
				error={attempts.ok ? undefined : attempts.message}
				isChanged={
					!attempts.ok || attempts.value !== settings.default_attempts_per_call
				}
				onDraftChange={setDraftText}
				onRestore={() =>
					setDraftText(String(settings.default_attempts_per_call))
				}
			/>
			<div className="model-calls-actions">
				<Button
					type="button"
					variant="secondary"
					disabled={!canSave}
					aria-busy={updateSettings.isPending || undefined}
					onClick={() => void save()}
				>
					<CheckIcon size={14} aria-hidden="true" />
					{updateSettings.isPending ? "Saving" : "Save attempts"}
				</Button>
			</div>
			{updateSettings.isError && (
				<Alert>
					{messageOf(updateSettings.error, "The attempts could not be saved.")}
				</Alert>
			)}
		</>
	);
}

/** The app default of the retry of every model call; an experiment can override it. */
export function ModelCallsSection() {
	const settings = useQuery(modelCallSettingsQueryOptions());
	return (
		<Section
			icon={Settings2Icon}
			title="General"
			titleId="general-model-settings-title"
		>
			<p className="hint">
				Applies to every type of model: LLM, embedding, rerank and judge.
			</p>
			{settings.isPending && (
				<Loader size="block" label="Loading the model call settings" />
			)}
			{settings.isError && (
				<Alert>
					{messageOf(settings.error, "Could not load the model call settings.")}
				</Alert>
			)}
			{settings.isSuccess && <AttemptsSetting settings={settings.data} />}
		</Section>
	);
}
