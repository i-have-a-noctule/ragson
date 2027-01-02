import { useState } from "react";
import { formatCost, formatPercent, formatSeconds } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import {
	CheckIcon,
	ClockIcon,
	CoinsIcon,
	type IconComponent,
	RefreshIcon,
} from "@/shared/ui/icons";
import type {
	EvaluationCaseResult,
	ScoringRule,
	TieBreak,
} from "../model/experiment-types";
import { TIE_BREAKS } from "../model/tie-break";
import {
	TIE_MEANING,
	type TieSide,
	tieExamplesOf,
} from "../model/tie-examples";

const TIE_ICONS: Record<TieBreak, IconComponent> = {
	latency: ClockIcon,
	cost: CoinsIcon,
};

/** The rule as a sentence, whose word is the control. */
function TieRule({
	tieBreak,
	onChange,
}: {
	tieBreak: TieBreak;
	onChange: (tieBreak: TieBreak) => void;
}) {
	return (
		<div className="tie-rule">
			<span>When two answers are equally good, the</span>
			<div
				className="segmented segmented-compact"
				role="radiogroup"
				aria-label="Who wins when two answers are equally good"
			>
				{TIE_BREAKS.map(({ id, word }) => {
					const Icon = TIE_ICONS[id];
					return (
						<label key={id}>
							<input
								type="radio"
								name="experiment_tie_break"
								checked={tieBreak === id}
								onChange={() => onChange(id)}
							/>
							<Icon size={14} aria-hidden="true" />
							{word}
						</label>
					);
				})}
			</div>
			<span>one wins.</span>
		</div>
	);
}

function TieAnswer({
	side,
	name,
	isWinner,
	tieBreak,
	rule,
}: {
	side: TieSide;
	name: string;
	isWinner: boolean;
	tieBreak: TieBreak;
	rule: ScoringRule;
}) {
	const factTexts: Record<TieBreak, string> = {
		latency: formatSeconds(side.latencyMs),
		cost: formatCost(side.costUsd, side.isCostEstimated),
	};
	return (
		<div className="tie-answer" data-wins={isWinner || undefined}>
			<p className="tie-answer-name">
				{name}
				{isWinner && (
					<span className="tie-answer-win">
						<CheckIcon size={12} aria-hidden="true" />
						Wins
					</span>
				)}
			</p>
			<dl>
				<div>
					<dt>{rule === "judge" ? "Correct" : "Checks"}</dt>
					<dd className="mc-mono">
						{rule === "judge"
							? formatPercent(side.quality)
							: side.quality === 1
								? "Passed"
								: "Not passed"}
					</dd>
				</div>
				{TIE_BREAKS.map(({ id, fact }) => (
					<div key={id} data-decides={tieBreak === id || undefined}>
						<dt>{fact}</dt>
						<dd className="mc-mono">{factTexts[id]}</dd>
					</div>
				))}
			</dl>
		</div>
	);
}

interface TieBreakExampleProps {
	cases: readonly EvaluationCaseResult[];
	tieBreak: TieBreak;
	rule: ScoringRule;
	names: ReadonlyMap<string, string>;
	onChange: (tieBreak: TieBreak) => void;
}

/** What decides a tie, shown on one real tie of this experiment. It changes every win rate. */
export function TieBreakExample({
	cases,
	tieBreak,
	rule,
	names,
	onChange,
}: TieBreakExampleProps) {
	const [position, setPosition] = useState(0);
	const examples = tieExamplesOf(cases, rule);
	const example = examples[position % Math.max(examples.length, 1)];
	return (
		<section className="tie-example" aria-label="How a tie is decided">
			<TieRule tieBreak={tieBreak} onChange={onChange} />
			{example ? (
				<div className="tie-example-body">
					<div className="tie-example-question">
						<span>A real tie from this experiment</span>
						<strong>{example.question}</strong>
						{examples.length > 1 && (
							<Button
								type="button"
								variant="text"
								onClick={() => setPosition(position + 1)}
							>
								<RefreshIcon size={14} aria-hidden="true" />
								Another tie
							</Button>
						)}
					</div>
					{example.sides.map((side) => (
						<TieAnswer
							key={side.contenderId}
							side={side}
							name={names.get(side.contenderId) ?? side.contenderId}
							isWinner={example.winners[tieBreak] === side.contenderId}
							tieBreak={tieBreak}
							rule={rule}
						/>
					))}
				</div>
			) : (
				<p className="hint">
					In this experiment both choices give the same result.
				</p>
			)}
			<p className="hint" aria-live="polite">
				{`Equally good: ${TIE_MEANING[rule]}. This rule never changes who answers best.`}
			</p>
		</section>
	);
}
