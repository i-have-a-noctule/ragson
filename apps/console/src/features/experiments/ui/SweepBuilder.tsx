import { useState } from "react";
import type { StrategyParameterCatalog } from "@/features/strategies";
import { Button } from "@/shared/ui/button";
import { LoopLabel } from "@/shared/ui/explainer/LoopCard";
import {
	HashIcon,
	ListPlusIcon,
	SlidersIcon,
	UsersIcon,
} from "@/shared/ui/icons";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import {
	type ContenderDraft,
	contenderTitle,
	readSweepValues,
	sweepableParameters,
	sweepContenders,
} from "../model/contender-draft";
import { SWEEP_LOOP } from "./metric-loops";

/**
 * The fast way to a single-variable sweep: one base contender, one setting, its values; one new
 * contender per value, with nothing else changed, so the effect of that setting is isolated.
 */
export function SweepBuilder({
	contenders,
	catalogOf,
	roomLeft,
	onAdd,
}: {
	contenders: readonly ContenderDraft[];
	catalogOf: (
		contender: ContenderDraft,
	) => StrategyParameterCatalog | undefined;
	roomLeft: number;
	onAdd: (added: ContenderDraft[]) => void;
}) {
	const [baseId, setBaseId] = useState<string | null>(null);
	const base =
		contenders.find((contender) => contender.contenderId === baseId) ??
		contenders[0];
	const parameters = sweepableParameters(
		base && catalogOf(base),
		base?.parameters,
	);
	const [parameterName, setParameterName] = useState<string | null>(null);
	const spec =
		parameters.find((candidate) => candidate.name === parameterName) ??
		parameters[0];
	const [valuesText, setValuesText] = useState("");
	const read = spec ? readSweepValues(valuesText, spec) : null;
	const tooMany = read?.ok === true && read.values.length > roomLeft;
	const problem =
		valuesText.trim() === ""
			? null
			: read && !read.ok
				? read.message
				: tooMany
					? `Room for ${roomLeft} more ${roomLeft === 1 ? "contender" : "contenders"}.`
					: null;
	if (!base) return null;
	return (
		<div className="sweep-builder">
			<div className="field">
				<Label htmlFor="sweep-base" icon={UsersIcon}>
					Copy of
				</Label>
				<Select
					value={base.contenderId}
					onValueChange={(next) => {
						setBaseId(next);
						setParameterName(null);
					}}
				>
					<SelectTrigger id="sweep-base">
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{contenders.map((contender) => (
							<SelectItem
								key={contender.contenderId}
								value={contender.contenderId}
							>
								{contenderTitle(contender, catalogOf(contender))}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</div>
			<div className="field">
				<LoopLabel loop={SWEEP_LOOP}>
					<Label htmlFor="sweep-setting" icon={SlidersIcon}>
						Setting
					</Label>
				</LoopLabel>
				<Select
					value={spec?.name ?? ""}
					onValueChange={setParameterName}
					disabled={parameters.length === 0}
				>
					<SelectTrigger id="sweep-setting">
						<SelectValue placeholder="No numeric setting" />
					</SelectTrigger>
					<SelectContent>
						{parameters.map((candidate) => (
							<SelectItem key={candidate.name} value={candidate.name}>
								{candidate.title}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</div>
			<div className="field">
				<Label htmlFor="sweep-values" icon={HashIcon}>
					Values
				</Label>
				<Input
					id="sweep-values"
					value={valuesText}
					placeholder={spec ? `For example 4, 8, 16 (now ${spec.default})` : ""}
					aria-invalid={problem ? true : undefined}
					onChange={(event) => setValuesText(event.target.value)}
				/>
				{problem && <p className="field-error">{problem}</p>}
			</div>
			<Button
				type="button"
				variant="secondary"
				disabled={!spec || !read?.ok || tooMany}
				onClick={() => {
					if (!spec || !read?.ok) return;
					onAdd(sweepContenders(contenders, base, spec, read.values));
					setValuesText("");
				}}
			>
				<ListPlusIcon size={14} aria-hidden="true" />
				Add the sweep
			</Button>
		</div>
	);
}
