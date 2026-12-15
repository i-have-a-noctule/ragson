import { formatInt } from "@/shared/lib/format";
import { BinaryIcon } from "@/shared/ui/icons";
import { BooleanSetting } from "@/shared/ui/SettingRow";
import {
	embeddingSizesOf,
	estimatedFootprint,
	footprintLabel,
	type IndexOptionCatalog,
	type IndexOptions,
	VECTOR_FORMAT_LABELS,
	vectorFormatsOf,
} from "../model/index-options";
import type { IndexInfo } from "../model/knowledge-base-types";
import { EmbeddingDimensionsField } from "./EmbeddingDimensionsField";
import { VectorFormatField } from "./VectorFormatField";

const PERCENT = 100;

type SizeOptions = Pick<IndexOptions, "embedding_dimensions" | "quantization">;

const FULL_VECTORS: SizeOptions = {
	embedding_dimensions: null,
	quantization: "none",
};

interface SmallerIndexFieldProps {
	catalog: IndexOptionCatalog | undefined;
	embeddingModel: string | null | undefined;
	storeType: IndexInfo["vector_store_type"] | null;
	storeName: string | null;
	options: IndexOptions;
	chunks: number | null;
	isOn: boolean;
	onToggle: (isOn: boolean) => void;
	onChange: (changed: Partial<SizeOptions>) => void;
}

/** The optional size and format of the vectors. Off keeps full vectors, which is right for most indexes. */
export function SmallerIndexField({
	catalog,
	embeddingModel,
	storeType,
	storeName,
	options,
	chunks,
	isOn,
	onToggle,
	onChange,
}: SmallerIndexFieldProps) {
	const sizes = embeddingSizesOf(catalog, embeddingModel);
	const holdsSmallerFormats = vectorFormatsOf(catalog, storeType).some(
		(format) => format.quantization !== "none" && format.rescore,
	);
	const isAvailable = sizes !== undefined || holdsSmallerFormats;
	const toggle = (nextIsOn: boolean) => {
		onToggle(nextIsOn);
		if (!nextIsOn) onChange(FULL_VECTORS);
	};
	const dimensions = options.embedding_dimensions ?? sizes?.full_size ?? null;
	return (
		<fieldset className="form-step">
			<legend className="form-step-title">
				<BinaryIcon aria-hidden="true" />
				Smaller vectors
				<span className="tag">Optional</span>
			</legend>
			{catalog && !isAvailable ? (
				<p className="hint">
					Not available here: {embeddingModel ?? "this model"} documents one
					vector size, and {storeName ?? "this store"} holds only float32
					vectors.
				</p>
			) : (
				<div className="setting-rows">
					<BooleanSetting
						id="smaller-index"
						title="Make the index smaller"
						hint="Skip this to keep full vectors. Smaller vectors need less memory, and the search is less exact."
						defaultText="Off"
						isChanged={isOn}
						checked={isOn}
						onCheckedChange={toggle}
						onRestore={() => toggle(false)}
					/>
				</div>
			)}
			{isOn && isAvailable && (
				<div className="smaller-index">
					<EmbeddingDimensionsField
						catalog={catalog}
						embeddingModel={embeddingModel}
						value={options.embedding_dimensions ?? null}
						onChange={(embedding_dimensions) =>
							onChange({ embedding_dimensions })
						}
					/>
					<VectorFormatField
						catalog={catalog}
						storeType={storeType}
						storeName={storeName}
						value={options.quantization}
						size={chunks && dimensions ? { chunks, dimensions } : null}
						onChange={(quantization) => onChange({ quantization })}
					/>
					{chunks && sizes && dimensions && (
						<Saving
							chunks={chunks}
							dimensions={dimensions}
							fullSize={sizes.full_size}
							quantization={options.quantization}
						/>
					)}
				</div>
			)}
		</fieldset>
	);
}

function Saving({
	chunks,
	dimensions,
	fullSize,
	quantization,
}: {
	chunks: number;
	dimensions: number;
	fullSize: number;
	quantization: IndexOptions["quantization"];
}) {
	const full = estimatedFootprint(chunks, fullSize, "none").search_memory_bytes;
	const chosen = estimatedFootprint(
		chunks,
		dimensions,
		quantization,
	).search_memory_bytes;
	const share = (chosen / full) * PERCENT;
	return (
		<div className="smaller-index-saving" aria-live="polite">
			<span className="smaller-index-track" aria-hidden="true">
				<span style={{ width: `${Math.max(1, share)}%` }} />
			</span>
			<p>
				<strong>~{footprintLabel(chosen)}</strong>{" "}
				{chosen === full
					? "of memory, the full size."
					: `of memory instead of ~${footprintLabel(full)}, ${formatInt(Math.round(PERCENT - share))}% less (${formatInt(dimensions)} numbers, ${VECTOR_FORMAT_LABELS[quantization]}).`}
			</p>
		</div>
	);
}
