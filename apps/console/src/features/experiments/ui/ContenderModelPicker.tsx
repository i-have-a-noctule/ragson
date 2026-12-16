import {
	LanguageModelPicker,
	ModelName,
	type ProviderSelection,
	type ProvidersState,
} from "@/features/providers";
import { Button } from "@/shared/ui/button";
import { ChevronDownIcon } from "@/shared/ui/icons";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";

type PickedCapability = "llm" | "embedding" | "decision";

const PICKER_LABELS: Record<PickedCapability, string> = {
	llm: "Language model",
	embedding: "Embedding model",
	decision: "Decision model",
};

interface ContenderModelPickerProps {
	id: string;
	capability: PickedCapability;
	providers: ProvidersState;
	selection: ProviderSelection | null;
	/** The shared model this contender uses when it picks none. */
	sharedModel: string | null;
	onSelectionChange: (selection: ProviderSelection | null) => void;
}

/** The model of one contender: the shared one, or its own pick in a popover (a part of this control). */
export function ContenderModelPicker({
	id,
	capability,
	providers,
	selection,
	sharedModel,
	onSelectionChange,
}: ContenderModelPickerProps) {
	const ownModel = selection?.model.trim() || null;
	const shownModel = ownModel ?? sharedModel;
	const ownProviderType =
		providers.status === "ready" && ownModel
			? (providers.connections.find(
					(connection) => connection.connection_id === selection?.connection_id,
				)?.provider_type ?? null)
			: null;
	return (
		<Popover>
			<PopoverTrigger asChild>
				<Button
					type="button"
					variant="quiet"
					id={id}
					className="contender-model-trigger"
				>
					{shownModel ? (
						<ModelName
							model={shownModel}
							providerType={ownProviderType}
							className="contender-model-name"
						/>
					) : (
						<span className="contender-model-name">Server default</span>
					)}
					<ChevronDownIcon size={14} aria-hidden="true" />
				</Button>
			</PopoverTrigger>
			<PopoverContent className="contender-model-popover">
				<LanguageModelPicker
					providers={providers}
					selection={selection}
					capability={capability}
					label={PICKER_LABELS[capability]}
					defaultLabel={
						sharedModel ? `Shared: ${sharedModel}` : "Shared: server default"
					}
					onSelectionChange={onSelectionChange}
				/>
			</PopoverContent>
		</Popover>
	);
}
