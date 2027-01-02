import {
	ConnectionName,
	ModelCombobox,
	ModelName,
	PlanUsageNotice,
	type ProviderSelection,
	type ProvidersState,
	useRoleDefault,
} from "@/features/providers";
import { CpuIcon } from "@/shared/ui/icons";
import { Label } from "@/shared/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";

const SERVER_DEFAULT_VALUE = "server-default";

interface EmbeddingPickerProps {
	providers: ProvidersState;
	selection: ProviderSelection | null;
	onSelectionChange: (selection: ProviderSelection | null) => void;
}

export function EmbeddingPicker({
	providers,
	selection,
	onSelectionChange,
}: EmbeddingPickerProps) {
	const roleDefault = useRoleDefault("embedding");
	if (providers.status !== "ready") return null;
	const roleDefaultProviderType =
		providers.connections.find(
			(connection) => connection.connection_id === roleDefault?.connection_id,
		)?.provider_type ?? null;
	const embeddingConnections = providers.connections.filter((connection) =>
		connection.enabled_capabilities.includes("embedding"),
	);
	const selectedConnection = embeddingConnections.find(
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
		<>
			<div className="parameter-grid">
				<div className="field">
					<Label htmlFor="index-embedding-connection" icon={CpuIcon}>
						Embedding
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
						<SelectTrigger id="index-embedding-connection">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value={SERVER_DEFAULT_VALUE}>
								{roleDefault?.model ? (
									<span className="logo-option">
										<span className="logo-option-prefix">Default:</span>
										<ModelName
											model={roleDefault.model}
											providerType={roleDefaultProviderType}
										/>
									</span>
								) : (
									"Server default"
								)}
							</SelectItem>
							{embeddingConnections.map((connection) => (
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
						label="Embedding model"
						connectionId={selection.connection_id}
						capability="embedding"
						value={selection.model}
						supportsLiveListing={supportsLiveListing}
						onChange={(model) => onSelectionChange({ ...selection, model })}
					/>
				)}
			</div>
			<PlanUsageNotice selections={[selection ?? roleDefault]} />
		</>
	);
}
