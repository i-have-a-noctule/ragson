import { useId } from "react";
import { formatInt } from "@/shared/lib/format";
import { LoopLabel } from "@/shared/ui/explainer/LoopCard";
import { RulerIcon } from "@/shared/ui/icons";
import { Label } from "@/shared/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import {
	embeddingSizesOf,
	type IndexOptionCatalog,
} from "../model/index-options";
import { INDEX_LOOPS } from "./index-loops";

const FULL_SIZE_VALUE = "full";

interface EmbeddingDimensionsFieldProps {
	catalog: IndexOptionCatalog | undefined;
	embeddingModel: string | null | undefined;
	value: number | null;
	onChange: (dimensions: number | null) => void;
}

/** How many numbers of each vector the index keeps. Only documented sizes are offered. */
export function EmbeddingDimensionsField({
	catalog,
	embeddingModel,
	value,
	onChange,
}: EmbeddingDimensionsFieldProps) {
	const fieldId = useId();
	const hintId = useId();
	const choices = embeddingSizesOf(catalog, embeddingModel);
	const fullSize = choices
		? `Full size (${formatInt(choices.full_size)})`
		: "Full size";
	return (
		<div className="field">
			<LoopLabel loop={INDEX_LOOPS.vectorSize}>
				<Label htmlFor={fieldId} icon={RulerIcon}>
					Vector size
				</Label>
			</LoopLabel>
			<Select
				value={value === null ? FULL_SIZE_VALUE : String(value)}
				disabled={!choices}
				onValueChange={(next) =>
					onChange(next === FULL_SIZE_VALUE ? null : Number(next))
				}
			>
				<SelectTrigger id={fieldId} aria-describedby={hintId}>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					<SelectItem value={FULL_SIZE_VALUE}>{fullSize}</SelectItem>
					{[...(choices?.sizes ?? [])].reverse().map((size) => (
						<SelectItem key={size} value={String(size)}>
							{formatInt(size)}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
			<p className="hint" id={hintId}>
				{choices
					? "A shorter vector needs less memory and loses some quality. The index embeds at full size, then cuts."
					: "The vendor of this embedding model documents no shorter size."}
			</p>
		</div>
	);
}
