import { type ReactNode, useEffect, useState } from "react";
import {
	clampToRange,
	type NumberRange,
	steppedValue,
} from "@/shared/lib/number-range";
import { Button } from "@/shared/ui/button";
import type { ConceptLoop } from "@/shared/ui/explainer/concept-loop";
import { LoopLabel } from "@/shared/ui/explainer/LoopCard";
import { type IconComponent, MinusIcon, PlusIcon } from "@/shared/ui/icons";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";

interface CompactFrameProps {
	id: string;
	label: string;
	icon: IconComponent;
	/** The tooltip: the default, the recommended band and the bounds. */
	guidance: string;
	isChanged: boolean;
	error?: string;
	/** The loop that the label plays; the control keeps the guidance as its tooltip. */
	loop?: ConceptLoop;
	/** The default and the band, under the loop. */
	loopNote?: string;
}

function CompactFrame({
	id,
	label,
	icon,
	guidance,
	isChanged,
	error,
	loop,
	loopNote,
	labelFor,
	children,
}: CompactFrameProps & { labelFor?: string; children: ReactNode }) {
	return (
		<div
			className="compact-setting"
			data-changed={isChanged || undefined}
			data-invalid={error ? true : undefined}
			title={loop ? undefined : guidance}
		>
			<LoopLabel loop={loop} note={loopNote}>
				<Label htmlFor={labelFor} id={`${id}-label`} icon={icon}>
					{label}
				</Label>
			</LoopLabel>
			{loop ? (
				<span className="guided-control" title={guidance}>
					{children}
				</span>
			) : (
				children
			)}
			{error && (
				<p className="compact-setting-error" id={`${id}-error`} role="alert">
					{error}
				</p>
			)}
		</div>
	);
}

interface CompactNumberSettingProps extends CompactFrameProps {
	value: number;
	range: NumberRange;
	onValueChange: (value: number) => void;
}

/**
 * A tunable number in a dense row (a contender pipeline): minus, the exact value, plus. The
 * SettingRow is the full version, with the hint and Restore, for a screen that tunes one item.
 */
export function CompactNumberSetting({
	value,
	range,
	onValueChange,
	...frame
}: CompactNumberSettingProps) {
	const [draft, setDraft] = useState(String(value));
	useEffect(() => setDraft(String(value)), [value]);
	const commit = () => {
		const typed = Number(draft);
		if (draft.trim() === "" || !Number.isFinite(typed)) {
			setDraft(String(value));
			return;
		}
		const next = clampToRange(range, typed);
		setDraft(String(next));
		if (next !== value) onValueChange(next);
	};
	const { id, label } = frame;
	return (
		<CompactFrame {...frame} labelFor={id}>
			<span className="compact-stepper">
				<Button
					type="button"
					variant="quiet"
					className="compact-step"
					aria-label={`Decrease ${label}`}
					disabled={value <= range.minimum}
					onClick={() => onValueChange(steppedValue(range, value, -1))}
				>
					<MinusIcon aria-hidden="true" />
				</Button>
				<Input
					className="compact-setting-input"
					id={id}
					type="number"
					inputMode={Number.isInteger(range.step) ? "numeric" : "decimal"}
					step={range.step}
					min={range.minimum}
					max={range.maximum}
					value={draft}
					aria-invalid={frame.error ? true : undefined}
					aria-describedby={frame.error ? `${id}-error` : undefined}
					onChange={(event) => setDraft(event.target.value)}
					onBlur={commit}
					onKeyDown={(event) => {
						if (event.key === "Enter") {
							event.preventDefault();
							commit();
						}
					}}
				/>
				<Button
					type="button"
					variant="quiet"
					className="compact-step"
					aria-label={`Increase ${label}`}
					disabled={value >= range.maximum}
					onClick={() => onValueChange(steppedValue(range, value, 1))}
				>
					<PlusIcon aria-hidden="true" />
				</Button>
			</span>
		</CompactFrame>
	);
}

interface CompactBooleanSettingProps extends CompactFrameProps {
	checked: boolean;
	onCheckedChange: (checked: boolean) => void;
}

export function CompactBooleanSetting({
	checked,
	onCheckedChange,
	...frame
}: CompactBooleanSettingProps) {
	const { id } = frame;
	return (
		<CompactFrame {...frame}>
			<Button
				type="button"
				variant="quiet"
				role="switch"
				className="compact-switch"
				aria-checked={checked}
				aria-labelledby={`${id}-label`}
				onClick={() => onCheckedChange(!checked)}
			>
				{checked ? "On" : "Off"}
			</Button>
		</CompactFrame>
	);
}

export interface ChoiceOption {
	value: string;
	label: string;
}

interface CompactChoiceSettingProps extends CompactFrameProps {
	value: string;
	options: readonly ChoiceOption[];
	onValueChange: (value: string) => void;
}

/** One value from a fixed list in a dense row, such as the answer style of a contender. */
export function CompactChoiceSetting({
	value,
	options,
	onValueChange,
	...frame
}: CompactChoiceSettingProps) {
	const { id } = frame;
	return (
		<CompactFrame {...frame} labelFor={id}>
			<Select value={value} onValueChange={onValueChange}>
				<SelectTrigger id={id} className="compact-setting-select">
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
		</CompactFrame>
	);
}

/** Any other control in a dense row (an index or model picker) with the same label and changed mark. */
export function CompactField({
	children,
	...frame
}: CompactFrameProps & { children: ReactNode }) {
	return (
		<CompactFrame {...frame} labelFor={frame.id}>
			{children}
		</CompactFrame>
	);
}
