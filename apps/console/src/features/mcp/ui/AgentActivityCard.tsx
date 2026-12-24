import {
	AgentIcon,
	AlertIcon,
	CheckIcon,
	type IconComponent,
	RefreshIcon,
} from "@/shared/ui/icons";
import { ProgressBar } from "@/shared/ui/ProgressBar";
import type { AgentCallState } from "../model/agent-activity";
import {
	type ActionView,
	type AgentView,
	currentAction,
	formatWorkTime,
	jobProgressOf,
	pillHeadline,
} from "../model/agent-activity-view";
import { HostMark } from "./HostMark";

const EARLIER_ACTIONS_SHOWN = 3;

const STATE_ICONS: Record<AgentCallState, IconComponent> = {
	running: RefreshIcon,
	waiting: RefreshIcon,
	done: CheckIcon,
	failed: AlertIcon,
};

const STATE_LABELS: Record<AgentCallState, string> = {
	running: "Running",
	waiting: "Waiting",
	done: "Done",
	failed: "Failed",
};

const checksText = (checks: number) => `Checked ${checks} times`;

function ActionRow({ action, now }: { action: ActionView; now: number }) {
	const Icon = STATE_ICONS[action.state];
	const timing = action.isOpen
		? formatWorkTime(now - Date.parse(action.startedAt))
		: null;
	return (
		<li className="agent-action" data-state={action.state}>
			<Icon
				size={14}
				className="agent-action-icon"
				aria-label={STATE_LABELS[action.state]}
			/>
			<span className="agent-action-text">
				<span className="agent-action-sentence">{action.sentence}</span>
				{action.checks !== null && (
					<span className="agent-action-note">{checksText(action.checks)}</span>
				)}
				{action.error && (
					<span className="agent-action-error">{action.error}</span>
				)}
			</span>
			{timing && <span className="agent-action-time mc-mono">{timing}</span>}
		</li>
	);
}

function AgentBlock({ agent, now }: { agent: AgentView; now: number }) {
	const current = currentAction(agent);
	const earlier = agent.actions
		.filter((action) => action !== current)
		.slice(0, EARLIER_ACTIONS_SHOWN);
	const progress = current?.progress ? jobProgressOf(current.progress) : null;
	return (
		<section className="agent-card-agent" aria-label={agent.label}>
			<header className="agent-card-agent-head">
				<HostMark host={agent.host} />
				<span className="agent-card-agent-name">{agent.label}</span>
				{agent.clientVersion && (
					<span className="agent-card-agent-version mc-mono">
						{agent.clientVersion}
					</span>
				)}
				<span className="agent-card-agent-time mc-mono">
					{formatWorkTime(now - Date.parse(agent.startedAt))}
				</span>
			</header>
			<ul className="agent-actions">
				{current && <ActionRow action={current} now={now} />}
				{current && progress && (
					<li className="agent-action-progress">
						<ProgressBar
							percent={progress.percent}
							label={current.sentence}
							caption={progress.caption}
						/>
					</li>
				)}
				{earlier.map((action) => (
					<ActionRow key={action.key} action={action} now={now} />
				))}
			</ul>
		</section>
	);
}

/** What each agent does in Ragson now, and its last actions. Read-only: it holds no action. */
export function AgentActivityCard({
	agents,
	now,
}: {
	agents: readonly AgentView[];
	now: number;
}) {
	return (
		<div className="agent-card">
			<p className="agent-card-head">
				<AgentIcon size={16} aria-hidden="true" />
				{pillHeadline(agents)}
			</p>
			{agents.map((agent) => (
				<AgentBlock key={agent.clientName} agent={agent} now={now} />
			))}
		</div>
	);
}
