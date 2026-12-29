import type { ReactNode } from "react";
import {
	type NumberRange,
	percentAlong,
	type RecommendedBand,
	steppedValue,
} from "@/shared/lib/number-range";
import { Button } from "@/shared/ui/button";
import type { ChoiceOption } from "@/shared/ui/CompactSetting";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/shared/ui/collapsible";
import type { ConceptLoop } from "@/shared/ui/explainer/concept-loop";
import { LoopLabel } from "@/shared/ui/explainer/LoopCard";
import { MinusIcon, PlusIcon, RotateCcwIcon } from "@/shared/ui/icons";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import { Slider } from "@/shared/ui/slider";

interface SettingRowProps {
	id: string;
	title: string;
	name?: string;
	hint?: string;
	recommendation?: string;
	defaultText: string;
	isChanged: boolean;
	error?: string;
	details?: ReactNode;
	/** The loop that the title plays. */
	loop?: ConceptLoop;
	onRestore: () => void;
}

interface NumberSettingProps extends SettingRowProps {
	draft: string;
	value: number;
	defaultValue: number;
	range: NumberRange;
	band?: RecommendedBand | null;
	invalid?: boolean;
	onDraftChange: (draft: string) => void;
}

interface BooleanSettingProps extends SettingRowProps {
	checked: boolean;
	onCheckedChange: (checked: boolean) => void;
}

interface ChoiceSettingProps extends SettingRowProps {
	value: string;
	options: readonly ChoiceOption[];
	onValueChange: (value: string) => void;
}

/**
 * One tunable value as an unframed row: the label, its hint and "Why this default" on the left,
 * the control on the right with its bounds and Restore under it. Rows stack in `.setting-rows`.
 */
function SettingRow({
	id,
	title,
	name,
	hint,
	recommendation,
	defaultText,
	isChanged,
	error,
	details,
	loop,
	onRestore,
	labelFor,
	children,
}: SettingRowProps & { labelFor?: string; children: ReactNode }) {
	return (
		<div
			className="setting-row"
			data-changed={isChanged || undefined}
			data-invalid={error ? true : undefined}
		>
			<div className="setting-row-text">
				<LoopLabel loop={loop}>
					{labelFor ? (
						<Label htmlFor={labelFor} className="setting-row-title">
							{title}
						</Label>
					) : (
						<span className="setting-row-title" id={`${id}-title`}>
							{title}
						</span>
					)}
				</LoopLabel>
				{name && <span className="setting-row-name">{name}</span>}
				{hint && (
					<p className="setting-row-hint" id={`${id}-hint`}>
						{hint}
					</p>
				)}
				{details && (
					<Collapsible className="setting-row-details">
						<CollapsibleTrigger>Why this default</CollapsibleTrigger>
						<CollapsibleContent>{details}</CollapsibleContent>
					</Collapsible>
				)}
			</div>
			<div className="setting-row-value">
				{children}
				<div className="setting-row-meta">
					<span id={`${id}-recommendation`}>{recommendation}</span>
					{isChanged && (
						<Button
							type="button"
							variant="text"
							className="setting-row-restore"
							aria-label={`Restore ${defaultText} for ${title}`}
							onClick={onRestore}
						>
							<RotateCcwIcon size={12} aria-hidden="true" />
							Restore {defaultText}
						</Button>
					)}
				</div>
				{error && (
					<p className="setting-row-error" id={`${id}-error`} role="alert">
						{error}
					</p>
				)}
			</div>
		</div>
	);
}

/** The recommended band and the default as marks on a 4px track, with the value as a dot. */
function BandMeter({
	range,
	band,
	defaultValue,
	value,
}: {
	range: NumberRange;
	band: RecommendedBand;
	defaultValue: number;
	value: number;
}) {
	return (
		<span className="setting-row-meter" aria-hidden="true">
			<span
				className="setting-row-meter-band"
				style={{
					"--band-start": `${percentAlong(range, band.low)}%`,
					"--band-end": `${percentAlong(range, band.high)}%`,
				}}
			/>
			<span
				className="setting-row-meter-default"
				style={{ "--mark-at": `${percentAlong(range, defaultValue)}%` }}
			/>
			<span
				className="setting-row-meter-value"
				style={{ "--mark-at": `${percentAlong(range, value)}%` }}
			/>
		</span>
	);
}

/**
 * A bounded number. A whole-number step gets minus, the field and plus; a decimal step gets a
 * short slider beside the field, because a step of 0.1 is slow to reach with buttons.
 */
export function NumberSetting({
	draft,
	value,
	defaultValue,
	range,
	band,
	invalid,
	onDraftChange,
	...row
}: NumberSettingProps) {
	const { id, title } = row;
	const isWholeStep = Number.isInteger(range.step);
	const field = (
		<Input
			className="setting-row-input"
			id={id}
			type="number"
			inputMode={isWholeStep ? "numeric" : "decimal"}
			step={range.step}
			min={range.minimum}
			max={range.maximum}
			value={draft}
			aria-describedby={`${id}-hint ${id}-recommendation ${id}-error`}
			aria-invalid={invalid || row.error ? true : undefined}
			onChange={(event) => onDraftChange(event.target.value)}
		/>
	);
	const meter = band && (
		<BandMeter
			range={range}
			band={band}
			defaultValue={defaultValue}
			value={value}
		/>
	);
	return (
		<SettingRow {...row} labelFor={id}>
			{isWholeStep ? (
				<span className="setting-row-control">
					<Button
						type="button"
						variant="secondary"
						className="setting-row-step"
						aria-label={`Decrease ${title}`}
						disabled={value <= range.minimum}
						onClick={() =>
							onDraftChange(String(steppedValue(range, value, -1)))
						}
					>
						<MinusIcon aria-hidden="true" />
					</Button>
					{field}
					<Button
						type="button"
						variant="secondary"
						className="setting-row-step"
						aria-label={`Increase ${title}`}
						disabled={value >= range.maximum}
						onClick={() => onDraftChange(String(steppedValue(range, value, 1)))}
					>
						<PlusIcon aria-hidden="true" />
					</Button>
				</span>
			) : (
				<span className="setting-row-control">
					<span className="setting-row-slide">
						<Slider
							className="setting-row-slider"
							min={range.minimum}
							max={range.maximum}
							step={range.step}
							value={[value]}
							label={title}
							onValueChange={([nextValue]) => {
								if (nextValue !== undefined) onDraftChange(String(nextValue));
							}}
						/>
						{meter}
					</span>
					{field}
				</span>
			)}
			{isWholeStep && meter}
		</SettingRow>
	);
}

export function BooleanSetting({
	checked,
	onCheckedChange,
	...row
}: BooleanSettingProps) {
	const { id } = row;
	return (
		<SettingRow {...row}>
			<Button
				type="button"
				variant="quiet"
				role="switch"
				className="setting-row-switch"
				aria-checked={checked}
				aria-labelledby={`${id}-title`}
				aria-describedby={`${id}-recommendation ${id}-error`}
				onClick={() => onCheckedChange(!checked)}
			>
				<span className="setting-row-switch-track" aria-hidden="true" />
				{checked ? "On" : "Off"}
			</Button>
		</SettingRow>
	);
}

export function ChoiceSetting({
	value,
	options,
	onValueChange,
	...row
}: ChoiceSettingProps) {
	const { id } = row;
	return (
		<SettingRow {...row} labelFor={id}>
			<Select value={value} onValueChange={onValueChange}>
				<SelectTrigger
					id={id}
					className="setting-row-select"
					aria-describedby={`${id}-recommendation ${id}-error`}
				>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					{options.map((option) => (
						<SelectItem key={option.value} value={option.value}>
							{option.label}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		</SettingRow>
	);
}
