import { Link } from "@tanstack/react-router";
import { Undo2 } from "lucide-react";

import { placeholderKeys } from "@/shared/lib/placeholder-keys";
import { Button } from "@/shared/ui/button";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import { useSidebar } from "@/shared/ui/sidebar";
import { ledgerOf } from "../model/parameter-summary";
import { useStrategyParameters } from "./useStrategyParameters";

const SKELETON_ENTRY_COUNT = 2;

export function ParameterLedger() {
	const { catalogQuery, overrides, resetAll, restoreParameter } =
		useStrategyParameters();
	const { isMobile, setOpenMobile } = useSidebar();
	const entries = ledgerOf(catalogQuery.data ?? [], overrides);
	return (
		<div className="side-group">
			<section className="side-card" aria-labelledby="parameter-ledger-title">
				<div className="side-card-head">
					<h2 className="side-card-title" id="parameter-ledger-title">
						Changes
					</h2>
					<span className="side-card-meta">{entries.length}</span>
				</div>
				{catalogQuery.isPending ? (
					placeholderKeys(SKELETON_ENTRY_COUNT).map((placeholderKey) => (
						<span key={placeholderKey} className="skeleton" />
					))
				) : entries.length === 0 ? (
					<p className="side-note">
						Every architecture runs with its research defaults. Open one and
						change a setting to list it here.
					</p>
				) : (
					<ul className="ledger-list">
						{entries.map((entry) => (
							<li
								key={`${entry.strategy}-${entry.parameterName}`}
								className="ledger-entry"
							>
								<Link
									className="ledger-entry-link"
									to="/strategies"
									search={{ architecture: entry.strategy }}
									onClick={() => {
										if (isMobile) setOpenMobile(false);
									}}
								>
									<span className="ledger-entry-strategy">
										{entry.strategyLabel}
									</span>
									<span className="ledger-entry-title">{entry.title}</span>
									<span className="ledger-entry-delta">
										<span className="ledger-entry-default">
											{entry.defaultText}
										</span>
										<span aria-hidden="true">→</span>
										<span className="ledger-entry-value">
											{entry.valueText}
										</span>
									</span>
								</Link>
								<Button
									type="button"
									variant="text"
									className="ledger-entry-restore"
									aria-label={`Restore ${entry.title} in ${entry.strategyLabel} to ${entry.defaultText}`}
									title={`Restore ${entry.defaultText}`}
									onClick={() =>
										restoreParameter(entry.strategy, entry.parameterName)
									}
								>
									<Undo2 aria-hidden="true" />
								</Button>
							</li>
						))}
					</ul>
				)}
				<p className="side-note">
					Saved in this browser. Changes apply to your next run.
				</p>
				<div className="ledger-actions">
					<ConfirmButton
						label="Reset every architecture"
						confirmLabel="Confirm reset"
						confirmNote={`Restores ${entries.length} ${entries.length === 1 ? "setting" : "settings"} to the defaults.`}
						variant="text"
						disabled={entries.length === 0}
						onConfirm={async () => resetAll()}
					/>
				</div>
			</section>
		</div>
	);
}
