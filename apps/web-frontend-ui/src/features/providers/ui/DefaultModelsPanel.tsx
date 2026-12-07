import {
	ArrowRight,
	ChevronRight,
	CircleAlert,
	Pencil,
	Plug,
	Plus,
	Users,
} from "lucide-react";

import { BrandLogo } from "@/shared/ui/BrandLogo";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { Section } from "@/shared/ui/Section";
import type { ProvidersState } from "../api/provider-queries";
import { describeCurrentDefault } from "../model/model-catalog";
import { verificationTag } from "../model/provider-board";
import { findConnection } from "../model/provider-inventory";
import { PROVIDER_LOGOS } from "../model/provider-logos";
import type { ProviderConnectionView } from "../model/provider-types";
import {
	OPTIONAL_ROLES,
	ROLE_SUMMARIES,
	ROLE_TABS,
	ROLE_TITLES,
	type RoleProblem,
	type RoleTab,
	roleProblems,
} from "../model/role-tabs";

type ReadyProvidersState = Extract<ProvidersState, { status: "ready" }>;

const listOf = (labels: string[]) =>
	labels.length > 1
		? `${labels.slice(0, -1).join(", ")} and ${labels.at(-1)}`
		: (labels[0] ?? "");

function RoleProblemNotice({
	problem,
	onFixConnection,
}: {
	problem: RoleProblem;
	onFixConnection: (connection: ProviderConnectionView) => void;
}) {
	const { connection, roles } = problem;
	const roleNames = listOf(roles.map((role) => ROLE_TITLES[role]));
	return (
		<div className="row-problem role-problem">
			<CircleAlert aria-hidden="true" />
			<p>
				{connection.display_name} is failing. {roleNames}{" "}
				{roles.length === 1 ? "uses" : "use"} it, so{" "}
				{roles.length === 1 ? "that role" : "those roles"} cannot run until it
				is fixed.{" "}
				<Button
					type="button"
					variant="text"
					onClick={() => onFixConnection(connection)}
				>
					{connection.editable ? (
						<>
							<Pencil size={14} aria-hidden="true" />
							Edit connection
						</>
					) : (
						<>
							View connection
							<ArrowRight size={14} aria-hidden="true" />
						</>
					)}
				</Button>
			</p>
		</div>
	);
}

interface RoleRowProps {
	role: RoleTab;
	state: ReadyProvidersState;
	hasProblem: boolean;
	onOpenRole: (role: RoleTab) => void;
}

function RoleRow({ role, state, hasProblem, onOpenRole }: RoleRowProps) {
	const { connections, defaults } = state;
	const selection = defaults.defaults[role];
	const connection = selection
		? findConnection(connections, selection.connection_id)
		: null;
	const tag = verificationTag(defaults.verifications?.[role]);
	const title = ROLE_TITLES[role];
	return (
		<li className="role-row">
			<div className="role-row-name">
				<span className="role-row-title">
					<span className="mc-name">{title}</span>
					{OPTIONAL_ROLES.has(role) && <span className="tag">Optional</span>}
					{hasProblem && (
						<span className="tag tag-unavailable">Connection failing</span>
					)}
				</span>
				<span className="mc-sub">{ROLE_SUMMARIES[role]}</span>
			</div>
			<button
				type="button"
				className="role-picker"
				data-empty={!selection || undefined}
				onClick={() => onOpenRole(role)}
			>
				<span className="sr-only">Change the {title} model. Now: </span>
				{selection ? (
					<>
						{connection && (
							<BrandLogo logo={PROVIDER_LOGOS[connection.provider_type]} />
						)}
						<span className="role-picker-model mc-mono">{selection.model}</span>
						{tag && (
							<span
								className="role-verification"
								data-tone={tag.tone}
								title={tag.reason}
							>
								{tag.label}
							</span>
						)}
					</>
				) : (
					<span className="role-picker-model">
						{describeCurrentDefault(role, defaults, connections)}
					</span>
				)}
				<ChevronRight className="role-picker-chevron" aria-hidden="true" />
			</button>
		</li>
	);
}

interface DefaultModelsPanelProps {
	state: ReadyProvidersState;
	canWrite: boolean;
	writeDisabledReason: string;
	onOpenRole: (role: RoleTab) => void;
	onFixConnection: (connection: ProviderConnectionView) => void;
	onAddConnection: () => void;
}

export function DefaultModelsPanel({
	state,
	canWrite,
	writeDisabledReason,
	onOpenRole,
	onFixConnection,
	onAddConnection,
}: DefaultModelsPanelProps) {
	const problems = roleProblems(state.defaults, state.connections);
	const rolesWithProblem = new Set(
		problems.flatMap((problem) => problem.roles),
	);
	return (
		<Section icon={Users} title="Roles" titleId="default-models-title">
			{state.connections.length === 0 ? (
				<EmptyState
					icon={Plug}
					title="No model provider is connected"
					action={
						<Button
							type="button"
							variant="secondary"
							disabled={!canWrite}
							title={canWrite ? undefined : writeDisabledReason}
							onClick={onAddConnection}
						>
							<Plus size={14} aria-hidden="true" />
							Add connection
						</Button>
					}
				>
					Connect a provider first. Then choose the model that each role uses.
				</EmptyState>
			) : (
				<>
					<p className="panel-intro">
						Experiments use these models unless they choose their own. Select a
						role to change its model.
					</p>
					{problems.map((problem) => (
						<RoleProblemNotice
							key={problem.connection.connection_id}
							problem={problem}
							onFixConnection={onFixConnection}
						/>
					))}
					<ul className="role-rows">
						{ROLE_TABS.map((role) => (
							<RoleRow
								key={role}
								role={role}
								state={state}
								hasProblem={rolesWithProblem.has(role)}
								onOpenRole={onOpenRole}
							/>
						))}
					</ul>
				</>
			)}
		</Section>
	);
}
