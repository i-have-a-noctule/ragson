import type { ModelCallPlan } from "../model/model-calls";

export function ModelCallLedger({ plan }: { plan: ModelCallPlan }) {
	return (
		<aside
			className="call-ledger"
			aria-labelledby="call-ledger-title"
			aria-live="polite"
		>
			<div className="call-ledger-head">
				<h2 className="eyebrow" id="call-ledger-title">
					Model calls per question
				</h2>
				<span className="call-ledger-count">{plan.total}</span>
				<span className="hint">
					{plan.isUpperBound
						? "At most. Fewer when the model answers before the cap."
						: "Every question, every run."}
				</span>
			</div>
			<ol className="call-ledger-list">
				{plan.calls.map((call) => (
					<li key={call.stageId} className="call-ledger-entry">
						<span className="call-ledger-badge">{call.badge}</span>
						<span className="call-ledger-text">
							<span className="call-ledger-stage">{call.stageLabel}</span>
							<span className="call-ledger-does">{call.does}</span>
						</span>
					</li>
				))}
			</ol>
			<p className="hint">
				Counts language model calls. Embedding the question for search is
				separate.
			</p>
		</aside>
	);
}
