import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { OptionCheckbox } from "@/shared/ui/OptionCheckbox";
import { type FieldDraft, lowerBoundOf } from "../model/parameter-fields";
import { stepOf } from "../model/parameter-range";
import type {
	ParameterSpec,
	ParameterValue,
	StrategyName,
} from "../model/strategy-types";
import { RangeRail } from "./RangeRail";

interface ParameterRowProps {
	strategy: StrategyName;
	spec: ParameterSpec;
	draft: FieldDraft;
	value: ParameterValue;
	error: string | undefined;
	isModified: boolean;
	isSelected: boolean;
	onDraftChange: (draft: FieldDraft) => void;
	onSelect: () => void;
}

export function ParameterRow({
	strategy,
	spec,
	draft,
	value,
	error,
	isModified,
	isSelected,
	onDraftChange,
	onSelect,
}: ParameterRowProps) {
	const id = `parameter-${strategy}-${spec.name}`;
	const describedBy = `${id}-hint ${id}-error`;
	const recommendation = (
		<span className="setting-row-hint" id={`${id}-hint`}>
			Recommended {spec.recommended_range}
		</span>
	);
	return (
		<li
			className="setting-row"
			data-modified={isModified}
			data-selected={isSelected}
			onFocus={onSelect}
		>
			{spec.type === "boolean" ? (
				<OptionCheckbox
					id={id}
					isLight
					className="setting-toggle"
					title={spec.title}
					meta={recommendation}
					checked={Boolean(draft)}
					describedBy={describedBy}
					onCheckedChange={onDraftChange}
				/>
			) : (
				<>
					<div className="setting-row-head">
						<div className="setting-row-title">
							<Label htmlFor={id}>{spec.title}</Label>
							{recommendation}
						</div>
						<Input
							className="number-input setting-input"
							id={id}
							type="number"
							inputMode={spec.type === "integer" ? "numeric" : "decimal"}
							step={stepOf(spec)}
							min={lowerBoundOf(spec) ?? undefined}
							max={spec.maximum ?? undefined}
							value={String(draft)}
							aria-describedby={describedBy}
							aria-invalid={error ? true : undefined}
							onChange={(event) => onDraftChange(event.target.value)}
						/>
					</div>
					<RangeRail
						spec={spec}
						value={Number(value)}
						label={spec.title}
						onValueChange={(nextValue) => onDraftChange(String(nextValue))}
					/>
				</>
			)}
			<p className="field-error" id={`${id}-error`} role="alert">
				{error ?? ""}
			</p>
		</li>
	);
}
