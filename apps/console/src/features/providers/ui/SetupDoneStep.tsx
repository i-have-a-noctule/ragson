import { BrandLogo } from "@/shared/ui/BrandLogo";
import { Button } from "@/shared/ui/button";
import { CheckIcon, CircleCheckIcon, PlusIcon } from "@/shared/ui/icons";
import { StepBar } from "@/shared/ui/StepBar";
import type { ProvidersState } from "../api/provider-queries";
import { setupStepHeading } from "../model/connection-setup";
import { describeCurrentDefault } from "../model/model-catalog";
import { PROVIDER_LOGOS } from "../model/provider-logos";
import type { ProviderConnectionView } from "../model/provider-types";
import { ROLE_TITLES, type RoleTab } from "../model/role-tabs";
import { StatusBadge } from "./StatusBadge";

type ReadyProvidersState = Extract<ProvidersState, { status: "ready" }>;

interface SetupDoneStepProps {
	state: ReadyProvidersState;
	connection: ProviderConnectionView;
	savedDefaults: readonly RoleTab[];
	onAddAnother: () => void;
	onFinish: () => void;
}

/** Step 4 of the guided setup: what was added and which defaults changed. */
export function SetupDoneStep({
	state,
	connection,
	savedDefaults,
	onAddAnother,
	onFinish,
}: SetupDoneStepProps) {
	return (
		<section className="record-form" aria-labelledby="setup-done-title">
			<StepBar
				heading={
					<div className="form-step-heading">
						<span className="form-step-number">{setupStepHeading("done")}</span>
						<h2 className="panel-title" id="setup-done-title">
							<CircleCheckIcon className="title-icon" aria-hidden="true" />
							Connection added
						</h2>
					</div>
				}
				actions={
					<>
						<Button type="button" variant="quiet" onClick={onAddAnother}>
							<PlusIcon size={14} aria-hidden="true" />
							Add another connection
						</Button>
						<Button type="button" variant="primary" onClick={onFinish}>
							<CheckIcon size={14} aria-hidden="true" />
							Done
						</Button>
					</>
				}
			/>
			<dl className="setup-summary">
				<div className="setup-summary-row">
					<dt>Connection</dt>
					<dd>
						<span className="provider-mark">
							<BrandLogo logo={PROVIDER_LOGOS[connection.provider_type]} />
						</span>
						<span>{connection.display_name}</span>
						<StatusBadge state={connection.status.state} />
					</dd>
				</div>
				{savedDefaults.length === 0 ? (
					<div className="setup-summary-row">
						<dt>Default models</dt>
						<dd className="hint">
							No default changed. Pick models for each role on Models when you
							are ready.
						</dd>
					</div>
				) : (
					savedDefaults.map((role) => (
						<div key={role} className="setup-summary-row">
							<dt>{ROLE_TITLES[role]}</dt>
							<dd className="setup-summary-model">
								{describeCurrentDefault(
									role,
									state.defaults,
									state.connections,
								)}
							</dd>
						</div>
					))
				)}
			</dl>
		</section>
	);
}
