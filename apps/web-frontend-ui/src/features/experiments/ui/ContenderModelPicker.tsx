import { ChevronDown } from "lucide-react";
import {
	LanguageModelPicker,
	type ProviderSelection,
	type ProvidersState,
} from "@/features/providers";
import { Button } from "@/shared/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";

interface ContenderModelPickerProps {
	id: string;
	capability: "llm" | "embedding";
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
	const shown = selection?.model.trim() || sharedModel || "Server default";
	return (
		<Popover>
			<PopoverTrigger asChild>
				<Button
					type="button"
					variant="quiet"
					id={id}
					className="contender-model-trigger"
				>
					<span className="contender-model-name">{shown}</span>
					<ChevronDown size={14} aria-hidden="true" />
				</Button>
			</PopoverTrigger>
			<PopoverContent className="contender-model-popover">
				<LanguageModelPicker
					providers={providers}
					selection={selection}
					capability={capability}
					label={capability === "llm" ? "Language model" : "Embedding model"}
					defaultLabel={
						sharedModel ? `Shared: ${sharedModel}` : "Shared: server default"
					}
					onSelectionChange={onSelectionChange}
				/>
			</PopoverContent>
		</Popover>
	);
}
