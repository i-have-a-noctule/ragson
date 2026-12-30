import { parameterLoopOf } from "@/features/strategies";
import { CompactField } from "@/shared/ui/CompactSetting";
import { RefreshIcon } from "@/shared/ui/icons";

const RESCORE_LOOP = parameterLoopOf({
	name: "rescore_quantized",
	title: "Rescore quantized vectors",
});

/** The rescore of a store that does it on every search, so there is no switch to show. */
export function RescoreReason({
	id,
	storeName,
}: {
	id: string;
	storeName: string;
}) {
	return (
		<CompactField
			id={id}
			label="Rescore quantized vectors"
			icon={RefreshIcon}
			guidance={`${storeName} orders the candidates with the full vectors on every search, and a search can not turn it off.`}
			isChanged={false}
			loop={RESCORE_LOOP}
		>
			<output id={id} className="mc-sub">
				Always on in {storeName}
			</output>
		</CompactField>
	);
}
