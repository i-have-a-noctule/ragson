import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { useState } from "react";

import { messageOf } from "@/shared/api/api-error";
import { connectionModelsQueryOptions } from "../api/provider-queries";
import { describeModelOption } from "../model/model-catalog";
import type { ProviderCapability } from "../model/provider-types";

interface ModelComboboxProps {
	id: string;
	label: string;
	connectionId: string;
	capability: ProviderCapability;
	value: string;
	placeholder?: string;
	supportsLiveListing: boolean;
	onChange: (model: string) => void;
}

export function ModelCombobox({
	id,
	label,
	connectionId,
	capability,
	value,
	placeholder,
	supportsLiveListing,
	onChange,
}: ModelComboboxProps) {
	const [listing, setListing] = useState<{ live: boolean } | null>(null);
	const models = useQuery({
		...connectionModelsQueryOptions(
			connectionId,
			capability,
			listing?.live ?? false,
		),
		enabled: listing !== null,
	});
	const listId = `${id}-models`;
	const options = models.data ?? [];
	const chosenOption = options.find((option) => option.model === value);
	const isUndownloadedLocalModel =
		chosenOption?.source === "local" && chosenOption.downloaded === false;

	return (
		<div className="field">
			<label className="field-label" htmlFor={id}>
				{label}
			</label>
			<div className="model-combobox">
				<input
					id={id}
					className="field-input"
					list={listId}
					value={value}
					placeholder={placeholder ?? "Pick or type a model id"}
					autoComplete="off"
					spellCheck={false}
					aria-invalid={isUndownloadedLocalModel || undefined}
					onFocus={() => setListing((current) => current ?? { live: false })}
					onChange={(event) => onChange(event.target.value)}
				/>
				{supportsLiveListing && (
					<button
						type="button"
						className="text-btn"
						aria-busy={models.isFetching || undefined}
						onClick={() => setListing({ live: true })}
					>
						<RefreshCw size={12} aria-hidden="true" /> Refresh from provider
					</button>
				)}
			</div>
			<datalist id={listId}>
				{options.map((option) => (
					<option
						key={option.model}
						value={option.model}
						label={describeModelOption(option)}
					/>
				))}
			</datalist>
			{models.isError && (
				<p className="field-error">
					{messageOf(models.error, "Could not load models.")}
				</p>
			)}
			{isUndownloadedLocalModel && (
				<p className="field-error">
					Download this model in Providers before using it.
				</p>
			)}
		</div>
	);
}
