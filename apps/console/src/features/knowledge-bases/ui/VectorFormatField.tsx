import {
	BinaryIcon,
	HashIcon,
	type IconComponent,
	InfoIcon,
	RulerIcon,
} from "@/shared/ui/icons";
import {
	estimatedFootprint,
	footprintLabel,
	type IndexOptionCatalog,
	type VectorQuantization,
	vectorFormatsOf,
} from "../model/index-options";
import type { IndexInfo } from "../model/knowledge-base-types";
import { ChoiceCard } from "./ChoiceCard";

const FORMATS: readonly {
	quantization: VectorQuantization;
	title: string;
	summary: string;
	icon: IconComponent;
}[] = [
	{
		quantization: "none",
		title: "float32",
		summary: "Every number in full. Nothing is lost.",
		icon: RulerIcon,
	},
	{
		quantization: "int8",
		title: "int8",
		summary:
			"One byte for each number. A search needs a quarter of the memory.",
		icon: HashIcon,
	},
	{
		quantization: "binary",
		title: "Binary",
		summary: "One bit for each number. The smallest, and it loses the most.",
		icon: BinaryIcon,
	},
];

const RESCORE_FACTS = {
	selectable: "Rescore on or off",
	always: "Always rescored",
} as const;

interface VectorFormatFieldProps {
	catalog: IndexOptionCatalog | undefined;
	storeType: IndexInfo["vector_store_type"] | null;
	storeName: string | null;
	value: VectorQuantization;
	/** The size of the index, when the chunks and the size of the vectors are known. */
	size: { chunks: number; dimensions: number } | null;
	onChange: (quantization: VectorQuantization) => void;
}

/** How the store holds each number. A format the store can not hold is off and says why. */
export function VectorFormatField({
	catalog,
	storeType,
	storeName,
	value,
	size,
	onChange,
}: VectorFormatFieldProps) {
	const formats = vectorFormatsOf(catalog, storeType);
	return (
		<fieldset className="form-step">
			<legend className="form-step-title">Vector format</legend>
			<div className="choice-grid">
				{FORMATS.map(({ quantization, title, summary, icon: Icon }) => {
					const choice = formats.find(
						(format) => format.quantization === quantization,
					);
					const isOff = quantization !== "none" && !choice?.rescore;
					const footprint = size
						? estimatedFootprint(size.chunks, size.dimensions, quantization)
						: null;
					return (
						<ChoiceCard
							key={quantization}
							name="vector_format"
							value={quantization}
							checked={value === quantization}
							disabled={isOff}
							icon={<Icon size={16} aria-hidden="true" />}
							title={title}
							summary={summary}
							facts={[
								...(footprint
									? [
											`Memory ~${footprintLabel(footprint.search_memory_bytes)}`,
											`Disk ~${footprintLabel(footprint.disk_bytes)}`,
										]
									: []),
								...(choice?.rescore ? [RESCORE_FACTS[choice.rescore]] : []),
							]}
							onChoose={() => onChange(quantization)}
						>
							{(isOff || choice?.note) && catalog && (
								<p className="chunk-context-note">
									<InfoIcon size={14} aria-hidden="true" />
									<span>
										{choice?.note ??
											`Not available in ${storeName ?? "this store"}.`}
									</span>
								</p>
							)}
						</ChoiceCard>
					);
				})}
			</div>
			<p className="hint">
				The sizes are estimates of the vectors alone. Compare formats inside one
				store: each store uses its own kind of index.
			</p>
		</fieldset>
	);
}
