import { OptionCheckbox } from "@/shared/ui/OptionCheckbox";

const MISSING_KNOWLEDGE_BASE_META = "not found on disk";

interface KnowledgeBasePickerProps {
	knowledgeBaseIds: string[] | null;
	selectedKnowledgeBaseIds: ReadonlySet<string>;
	disabled?: boolean;
	onToggle: (knowledgeBaseId: string, isSelected: boolean) => void;
}

export function KnowledgeBasePicker({
	knowledgeBaseIds,
	selectedKnowledgeBaseIds,
	disabled,
	onToggle,
}: KnowledgeBasePickerProps) {
	const isListLoaded = knowledgeBaseIds !== null;
	const knownKnowledgeBaseIds = new Set(knowledgeBaseIds ?? []);
	const unlistedKnowledgeBaseIds = [...selectedKnowledgeBaseIds]
		.filter((knowledgeBaseId) => !knownKnowledgeBaseIds.has(knowledgeBaseId))
		.sort();
	const hasNothingToShow =
		knownKnowledgeBaseIds.size === 0 && unlistedKnowledgeBaseIds.length === 0;
	if (hasNothingToShow) {
		return (
			<p className="hint">
				{isListLoaded
					? "No knowledge bases found."
					: "Could not load the knowledge bases."}
			</p>
		);
	}
	return (
		<div className="options options-inline">
			{[...knownKnowledgeBaseIds].map((knowledgeBaseId) => (
				<OptionCheckbox
					key={knowledgeBaseId}
					isLight
					title={knowledgeBaseId}
					checked={selectedKnowledgeBaseIds.has(knowledgeBaseId)}
					disabled={disabled}
					onCheckedChange={(isSelected) =>
						onToggle(knowledgeBaseId, isSelected)
					}
				/>
			))}
			{unlistedKnowledgeBaseIds.map((knowledgeBaseId) => (
				<OptionCheckbox
					key={knowledgeBaseId}
					isLight
					title={knowledgeBaseId}
					meta={isListLoaded ? MISSING_KNOWLEDGE_BASE_META : undefined}
					checked
					disabled={disabled}
					onCheckedChange={(isSelected) =>
						onToggle(knowledgeBaseId, isSelected)
					}
				/>
			))}
		</div>
	);
}
