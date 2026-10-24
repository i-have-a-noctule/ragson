import { Button } from "@/shared/ui/button";
import {
	describeBounds,
	formatParameterValue,
	lowerBoundOf,
} from "../model/parameter-fields";
import { STANDING_LABELS, standingOf } from "../model/parameter-range";
import { stageLabelsOf } from "../model/pipeline-stages";
import type {
	ParameterSpec,
	ParameterValue,
	StrategyName,
} from "../model/strategy-types";
import { RangeRail } from "./RangeRail";

interface ParameterInspectorProps {
	strategy: StrategyName;
	spec: ParameterSpec;
	value: ParameterValue;
	isModified: boolean;
	onRestore: () => void;
}

export function ParameterInspector({
	strategy,
	spec,
	value,
	isModified,
	onRestore,
}: ParameterInspectorProps) {
	const titleId = `inspector-${strategy}-${spec.name}`;
	const stageLabels = stageLabelsOf(strategy, spec.name);
	const standing = typeof value === "number" ? standingOf(spec, value) : null;
	const bounds = describeBounds(spec);
	const defaultText = formatParameterValue(spec, spec.default);
	return (
		<aside className="parameter-inspector" aria-labelledby={titleId}>
			<div className="parameter-inspector-head">
				<span className="eyebrow">
					{stageLabels.length ? stageLabels.join(" · ") : "Setting"}
				</span>
				<h3 className="block-title" id={titleId}>
					{spec.title}
				</h3>
			</div>
			<div className="parameter-inspector-reading">
				<span className="parameter-inspector-value">
					{formatParameterValue(spec, value)}
				</span>
				{standing && (
					<span className="tag" data-standing={standing}>
						{STANDING_LABELS[standing]}
					</span>
				)}
			</div>
			{typeof value === "number" && (
				<div className="parameter-inspector-scale">
					<RangeRail spec={spec} value={value} />
					<div className="range-rail-scale" aria-hidden="true">
						<span>{lowerBoundOf(spec)}</span>
						<span>{spec.maximum}</span>
					</div>
				</div>
			)}
			<dl className="parameter-inspector-facts">
				<div>
					<dt>Recommended</dt>
					<dd>{spec.recommended_range}</dd>
				</div>
				<div>
					<dt>Default</dt>
					<dd>{defaultText}</dd>
				</div>
				{bounds && (
					<div>
						<dt>Allowed</dt>
						<dd>{bounds}</dd>
					</div>
				)}
			</dl>
			<p className="parameter-inspector-description">{spec.description}</p>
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
							</a>
						</li>
					))}
				</ul>
			)}
			<Button
				type="button"
				variant="text"
				disabled={!isModified}
				onClick={onRestore}
			>
				Use the default ({defaultText})
			</Button>
		</aside>
	);
}
