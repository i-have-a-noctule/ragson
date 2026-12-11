import {
	formatParameterValue,
	type ParameterSpec,
	type ParameterValue,
	railBoundsOf,
	stepOf,
} from "@/features/strategies";
import {
	CompactBooleanSetting,
	CompactChoiceSetting,
	CompactNumberSetting,
} from "@/shared/ui/CompactSetting";
import { HashIcon, ListChecksIcon, ToggleLeftIcon } from "@/shared/ui/icons";

interface ParameterSettingControlProps {
	id: string;
	spec: ParameterSpec;
	label?: string;
	value: ParameterValue;
	isChanged: boolean;
	error?: string;
	onValueChange: (value: ParameterValue) => void;
}

function guidanceOf(spec: ParameterSpec): string {
	const parts = [`Default ${formatParameterValue(spec, spec.default)}`];
	if (spec.recommended_range)
		parts.push(`recommended ${spec.recommended_range}`);
	return `${spec.title}: ${parts.join(", ")}. ${spec.description}`.trim();
}

/** One tunable value of a contender, drawn by the compact setting that fits its type. */
export function ParameterSettingControl({
	id,
	spec,
	label = spec.title,
	value,
	isChanged,
	error,
	onValueChange,
}: ParameterSettingControlProps) {
	const frame = { id, label, guidance: guidanceOf(spec), isChanged, error };
	if (spec.type === "boolean")
		return (
			<CompactBooleanSetting
				{...frame}
				icon={ToggleLeftIcon}
				checked={Boolean(value)}
				onCheckedChange={onValueChange}
			/>
		);
	if (spec.type === "choice")
		return (
			<CompactChoiceSetting
				{...frame}
				icon={ListChecksIcon}
				value={String(value)}
				options={spec.options}
				onValueChange={onValueChange}
			/>
		);
	const range = railBoundsOf(spec) ?? {
		minimum: 0,
		maximum: Math.max(Number(spec.default) * 2, stepOf(spec)),
		step: stepOf(spec),
	};
	return (
		<CompactNumberSetting
			{...frame}
			icon={HashIcon}
			guidance={`${frame.guidance} From ${range.minimum} to ${range.maximum}.`}
			value={Number(value)}
			range={range}
			onValueChange={onValueChange}
		/>
	);
}
