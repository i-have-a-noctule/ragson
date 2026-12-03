import { Cpu } from "lucide-react";
import {
	ModelCombobox,
	type ProviderSelection,
	type ProvidersState,
} from "@/features/providers";
import { Label } from "@/shared/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";

const SERVER_DEFAULT_VALUE = "server-default";

interface LanguageModelPickerProps {
	providers: ProvidersState;
	selection: ProviderSelection | null;
	onSelectionChange: (selection: ProviderSelection | null) => void;
}

export function LanguageModelPicker({
	providers,
	selection,
	onSelectionChange,
}: LanguageModelPickerProps) {
	if (providers.status !== "ready") return null;
	const languageModelConnections = providers.connections.filter((connection) =>
		connection.enabled_capabilities.includes("llm"),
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
				<Label htmlFor="generation-llm-connection" icon={Cpu}>
					Language model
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
					<SelectTrigger id="generation-llm-connection">
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value={SERVER_DEFAULT_VALUE}>Server default</SelectItem>
						{languageModelConnections.map((connection) => (
							<SelectItem
								key={connection.connection_id}
								value={connection.connection_id}
							>
								{connection.display_name}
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
					capability="llm"
					value={selection.model}
					supportsLiveListing={supportsLiveListing}
					onChange={(model) => onSelectionChange({ ...selection, model })}
				/>
			)}
		</div>
	);
}
