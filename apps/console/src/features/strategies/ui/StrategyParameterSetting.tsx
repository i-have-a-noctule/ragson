import { ExternalLinkIcon } from "@/shared/ui/icons";
import {
	BooleanSetting,
	ChoiceSetting,
	NumberSetting,
} from "@/shared/ui/SettingRow";
import {
	type FieldDraft,
	formatParameterValue,
	lowerBoundOf,
} from "../model/parameter-fields";
import {
	parseRecommendedRange,
	railBoundsOf,
	stepOf,
} from "../model/parameter-range";
import type {
	ParameterSpec,
	ParameterValue,
	StrategyName,
} from "../model/strategy-types";
import { parameterLoopOf } from "./parameter-loops";

interface StrategyParameterSettingProps {
	strategy: StrategyName;
	spec: ParameterSpec;
	draft: FieldDraft;
	value: ParameterValue;
	error: string | undefined;
	isChanged: boolean;
	onDraftChange: (draft: FieldDraft) => void;
	onRestore: () => void;
}

function ParameterGuidance({ spec }: { spec: ParameterSpec }) {
	return (
		<div className="setting-guidance">
			<p>{spec.description}</p>
			{spec.sources.length > 0 && (
				<ul className="source-list" aria-label="Sources">
					{spec.sources.map((source) => (
						<li key={source.url}>
							<a
								className="source-link"
								href={source.url}
								target="_blank"
								rel="noopener noreferrer"
							>
								{source.label}
								<ExternalLinkIcon size={12} aria-hidden="true" />
							</a>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}

export function StrategyParameterSetting({
	strategy,
	spec,
	draft,
	value,
	error,
	isChanged,
	onDraftChange,
	onRestore,
}: StrategyParameterSettingProps) {
	const frame = {
		id: `parameter-${strategy}-${spec.name}`,
		title: spec.title,
		name: spec.name,
		recommendation: `Recommended ${spec.recommended_range}`,
		defaultText: formatParameterValue(spec, spec.default),
		isChanged,
		error,
		details: spec.description ? <ParameterGuidance spec={spec} /> : undefined,
		loop: parameterLoopOf(spec),
		onRestore,
	};
	if (spec.type === "boolean") {
		return (
			<BooleanSetting
				{...frame}
				checked={Boolean(draft)}
				onCheckedChange={onDraftChange}
			/>
		);
	}
	if (spec.type === "choice") {
		return (
			<ChoiceSetting
				{...frame}
				value={String(draft)}
				options={spec.options}
				onValueChange={onDraftChange}
			/>
		);
	}
	// The catalog bounds every number today; the fallback keeps an unbounded future setting editable.
	const range = railBoundsOf(spec) ?? {
		minimum: lowerBoundOf(spec) ?? 0,
		maximum: Math.max(Number(spec.default) * 2, stepOf(spec)),
		step: stepOf(spec),
	};
	return (
		<NumberSetting
			{...frame}
			draft={String(draft)}
			value={Number(value)}
			defaultValue={Number(spec.default)}
			range={range}
			band={parseRecommendedRange(spec.recommended_range)}
			onDraftChange={onDraftChange}
		/>
	);
}
