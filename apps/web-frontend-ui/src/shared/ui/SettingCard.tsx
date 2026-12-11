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

interface SettingFrameProps {
	id: string;
	title: string;
	name?: string;
	hint?: string;
	recommendation?: string;
	defaultText: string;
	isChanged: boolean;
	error?: string;
	details?: ReactNode;
	onRestore: () => void;
}

interface NumberSettingProps extends SettingFrameProps {
	draft: string;
	value: number;
	defaultValue: number;
	range: NumberRange;
	band?: RecommendedBand | null;
	invalid?: boolean;
	onDraftChange: (draft: string) => void;
}

interface BooleanSettingProps extends SettingFrameProps {
	checked: boolean;
	onCheckedChange: (checked: boolean) => void;
}

interface ChoiceSettingProps extends SettingFrameProps {
	value: string;
	options: readonly ChoiceOption[];
	onValueChange: (value: string) => void;
}

function SettingFrame({
	id,
	title,
	name,
	hint,
	recommendation,
	defaultText,
	isChanged,
	error,
	details,
	onRestore,
	labelFor,
	children,
}: SettingFrameProps & { labelFor?: string; children: ReactNode }) {
	return (
		<div className="setting-card" data-changed={isChanged}>
			<div className="setting-card-head">
				<span className="setting-card-title">
					{labelFor ? (
						<Label htmlFor={labelFor}>{title}</Label>
					) : (
						<span className="field-label" id={`${id}-title`}>
							{title}
						</span>
					)}
					{name && <span className="setting-card-name">{name}</span>}
				</span>
				{isChanged && <span className="tag setting-card-tag">changed</span>}
			</div>
			{hint && (
				<p className="setting-card-hint" id={`${id}-hint`}>
					{hint}
				</p>
			)}
			{children}
			<div className="setting-card-foot">
				<span id={`${id}-recommendation`}>{recommendation}</span>
				{isChanged && (
					<Button
						type="button"
						variant="text"
						className="setting-card-restore"
						aria-label={`Restore ${title} to ${defaultText}`}
						onClick={onRestore}
					>
						<RotateCcwIcon size={14} aria-hidden="true" />
						Restore {defaultText}
					</Button>
				)}
			</div>
			<p className="field-error" id={`${id}-error`} role="alert">
				{error ?? ""}
			</p>
			{details && (
				<Collapsible className="setting-card-details">
					<CollapsibleTrigger>Why this default</CollapsibleTrigger>
					<CollapsibleContent>{details}</CollapsibleContent>
				</Collapsible>
			)}
		</div>
	);
}

export function NumberSetting({
	draft,
	value,
	defaultValue,
	range,
	band,
	invalid,
	onDraftChange,
	...frame
}: NumberSettingProps) {
	const { id, title } = frame;
	const step = (direction: 1 | -1) =>
		onDraftChange(String(steppedValue(range, value, direction)));
	return (
		<SettingFrame {...frame} labelFor={id}>
			<div className="setting-card-stepper">
				<Button
					type="button"
					variant="secondary"
					className="setting-card-step"
					aria-label={`Decrease ${title}`}
					disabled={value <= range.minimum}
					onClick={() => step(-1)}
				>
					<MinusIcon aria-hidden="true" />
				</Button>
				<Input
					className="setting-card-input"
					id={id}
					type="number"
					inputMode={Number.isInteger(range.step) ? "numeric" : "decimal"}
					step={range.step}
					min={range.minimum}
					max={range.maximum}
					value={draft}
					aria-describedby={`${id}-hint ${id}-recommendation ${id}-error`}
					aria-invalid={invalid || frame.error ? true : undefined}
					onChange={(event) => onDraftChange(event.target.value)}
				/>
				<Button
					type="button"
					variant="secondary"
					className="setting-card-step"
					aria-label={`Increase ${title}`}
					disabled={value >= range.maximum}
					onClick={() => step(1)}
				>
					<PlusIcon aria-hidden="true" />
				</Button>
			</div>
			<div className="setting-rail">
				<div className="setting-rail-marks" aria-hidden="true">
					{band && (
						<span
							className="setting-rail-band"
							style={{
								"--band-start": `${percentAlong(range, band.low)}%`,
								"--band-end": `${percentAlong(range, band.high)}%`,
							}}
						/>
					)}
					<span
						className="setting-rail-default"
						style={{ "--mark-at": `${percentAlong(range, defaultValue)}%` }}
					/>
				</div>
				<Slider
					min={range.minimum}
					max={range.maximum}
					step={range.step}
					value={[value]}
					label={title}
					onValueChange={([nextValue]) => {
						if (nextValue !== undefined) onDraftChange(String(nextValue));
					}}
				/>
			</div>
		</SettingFrame>
	);
}

export function BooleanSetting({
	checked,
	onCheckedChange,
	...frame
}: BooleanSettingProps) {
	const { id } = frame;
	return (
		<SettingFrame {...frame}>
			<Button
				type="button"
				variant="secondary"
				role="switch"
				className="setting-card-switch"
				aria-checked={checked}
				aria-labelledby={`${id}-title`}
				aria-describedby={`${id}-recommendation ${id}-error`}
				onClick={() => onCheckedChange(!checked)}
			>
				{checked ? "On" : "Off"}
			</Button>
		</SettingFrame>
	);
}

export function ChoiceSetting({
	value,
	options,
	onValueChange,
	...frame
}: ChoiceSettingProps) {
	const { id } = frame;
	return (
		<SettingFrame {...frame} labelFor={id}>
			<Select value={value} onValueChange={onValueChange}>
				<SelectTrigger
					id={id}
					className="setting-card-select"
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
		</SettingFrame>
	);
}
