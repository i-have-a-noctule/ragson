import { Slider } from "@/shared/ui/slider";
import {
	percentAlong,
	railBoundsOf,
	railMarksOf,
} from "../model/parameter-range";
import type { ParameterSpec } from "../model/strategy-types";

interface RangeRailProps {
	spec: ParameterSpec;
	value: number;
	label?: string;
	onValueChange?: (value: number) => void;
}

export function RangeRail({
	spec,
	value,
	label,
	onValueChange,
}: RangeRailProps) {
	const bounds = railBoundsOf(spec);
	if (!bounds) return null;
	const marks = railMarksOf(spec, bounds);
	return (
		<div className="range-rail">
			<div className="range-rail-marks" aria-hidden="true">
				{!onValueChange && <span className="range-rail-line" />}
				{marks.band && (
					<span
						className="range-rail-band"
						style={{
							"--band-start": `${marks.band.start}%`,
							"--band-end": `${marks.band.end}%`,
						}}
					/>
				)}
				<span
					className="range-rail-default"
					style={{ "--mark-at": `${marks.defaultAt}%` }}
				/>
				{!onValueChange && (
					<span
						className="range-rail-value"
						style={{ "--mark-at": `${percentAlong(bounds, value)}%` }}
					/>
				)}
			</div>
			{onValueChange && (
				<Slider
					min={bounds.minimum}
					max={bounds.maximum}
					step={bounds.step}
					value={[value]}
					label={label}
					onValueChange={([nextValue]) => {
						if (nextValue !== undefined) onValueChange(nextValue);
					}}
				/>
			)}
		</div>
	);
}
