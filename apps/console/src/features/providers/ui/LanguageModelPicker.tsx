import { useId } from "react";
import { CpuIcon } from "@/shared/ui/icons";
import { Label } from "@/shared/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import type { ProvidersState } from "../api/provider-queries";
import type {
	ProviderCapability,
	ProviderSelection,
} from "../model/provider-types";
import { ConnectionName } from "./ConnectionName";
import { ModelCombobox } from "./ModelCombobox";

const SERVER_DEFAULT_VALUE = "server-default";

interface LanguageModelPickerProps {
	providers: ProvidersState;
	selection: ProviderSelection | null;
	onSelectionChange: (selection: ProviderSelection | null) => void;
	/** The kind of model to pick; an embedding picker lists the embedding connections. */
	capability?: Extract<ProviderCapability, "llm" | "embedding" | "decision">;
	label?: string;
	/** What the first option is called: the model used when nothing is picked here. */
	defaultLabel?: string;
}

/** A model for one job: a connection with the capability, then one of its models, or the default. */
export function LanguageModelPicker({
	providers,
	selection,
	onSelectionChange,
	capability = "llm",
	label = "Language model",
	defaultLabel = "Server default",
}: LanguageModelPickerProps) {
	const connectionFieldId = useId();
	if (providers.status !== "ready") return null;
	const languageModelConnections = providers.connections.filter((connection) =>
		connection.enabled_capabilities.includes(capability),
	);
	const selectedConnection = languageModelConnections.find(
		(connection) => connection.connection_id === selection?.connection_id,
	);
	const supportsLiveListing = Boolean(
		selectedConnection &&
			providers.catalog.types.find(
				(providerType) =>
					providerType.provider_type === selectedConnection.provider_type,
			)?.supports_live_model_listing,
	);
	return (
		<div className="parameter-grid">
			<div className="field">
				<Label htmlFor={connectionFieldId} icon={CpuIcon}>
					{label}
				</Label>
				<Select
					value={selection?.connection_id ?? SERVER_DEFAULT_VALUE}
					onValueChange={(connectionId) =>
						onSelectionChange(
							connectionId === SERVER_DEFAULT_VALUE
								? null
								: { connection_id: connectionId, model: "" },
						)
					}
				>
					<SelectTrigger id={connectionFieldId}>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value={SERVER_DEFAULT_VALUE}>{defaultLabel}</SelectItem>
						{languageModelConnections.map((connection) => (
							<SelectItem
								key={connection.connection_id}
								value={connection.connection_id}
							>
								<ConnectionName connection={connection} />
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</div>
			{selection && (
				<ModelCombobox
					key={selection.connection_id}
					label="Model"
					connectionId={selection.connection_id}
					capability={capability}
					value={selection.model}
					supportsLiveListing={supportsLiveListing}
					onChange={(model) => onSelectionChange({ ...selection, model })}
				/>
			)}
		</div>
	);
}
