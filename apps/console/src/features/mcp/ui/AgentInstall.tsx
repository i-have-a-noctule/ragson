import { Tabs as TabsPrimitive } from "radix-ui";
import type { ReactNode } from "react";
import { Button } from "@/shared/ui/button";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/shared/ui/collapsible";
import {
	DocumentIcon,
	DownloadIcon,
	ExternalLinkIcon,
	type IconComponent,
	MessageSquareIcon,
	TerminalIcon,
} from "@/shared/ui/icons";
import {
	CONNECTION_TEST_PROMPT,
	installPromptOf,
} from "../model/agent-install";
import { INSTALL_WAYS, type InstallWay } from "../model/connect-agent-search";
import type { McpHost, McpSetupStep } from "../model/mcp-hosts";
import { CodeSnippet } from "./CodeSnippet";
import { CopyButton } from "./CopyButton";
import { ExistingEntryHint } from "./ExistingEntryHint";

const isInstallWay = (value: string): value is InstallWay =>
	INSTALL_WAYS.some((way) => way === value);

function manualWayOf(host: McpHost): { icon: IconComponent; label: string } {
	if (host.installLink) return { icon: DownloadIcon, label: "One click" };
	return host.setup.kind === "command"
		? { icon: TerminalIcon, label: "Run a command" }
		: { icon: DocumentIcon, label: "Edit the config" };
}

const setupCodeOf = (setup: McpSetupStep, mcpUrl: string) =>
	setup.kind === "command" ? setup.command(mcpUrl) : setup.snippet(mcpUrl);

interface InstallStepProps {
	title: string;
	children: ReactNode;
}

function InstallStep({ title, children }: InstallStepProps) {
	return (
		<li>
			<h2>{title}</h2>
			{children}
		</li>
	);
}

function TestStep({ title, lead }: { title: string; lead: string }) {
	return (
		<InstallStep title={title}>
			<p className="mcp-step-text">{lead}</p>
			<p className="mcp-prompt-text">{CONNECTION_TEST_PROMPT}</p>
			<CopyButton
				text={CONNECTION_TEST_PROMPT}
				label="Copy test prompt"
				variant="text"
			/>
		</InstallStep>
	);
}

interface HostInstallProps {
	host: McpHost;
	mcpUrl: string;
}

function LinkSetup({
	host,
	mcpUrl,
	installUrl,
}: HostInstallProps & { installUrl: string }) {
	const { setup } = host;
	return (
		<InstallStep title={`Add Ragson to ${host.label}`}>
			<p className="mcp-step-text">
				The button opens {host.label}. Accept the request there.
			</p>
			<Button asChild variant="primary">
				<a href={installUrl}>
					<DownloadIcon size={16} aria-hidden="true" />
					{host.installLabel}
					<ExternalLinkIcon size={16} aria-hidden="true" />
				</a>
			</Button>
			<Collapsible className="connect-agent-fallback">
				<CollapsibleTrigger>
					{setup.kind === "command" ? "Use a command" : "Edit the config"}
				</CollapsibleTrigger>
				<CollapsibleContent className="mc-stack">
					{setup.kind === "config" && (
						<p className="mcp-step-text mc-mono">{setup.filePath}</p>
					)}
					<CodeSnippet
						code={setupCodeOf(setup, mcpUrl)}
						label={setup.kind === "command" ? "Command" : "Config"}
					/>
				</CollapsibleContent>
			</Collapsible>
		</InstallStep>
	);
}

function CodeSetup({ host: { setup }, mcpUrl }: HostInstallProps) {
	const code = setupCodeOf(setup, mcpUrl);
	const isCommand = setup.kind === "command";
	return (
		<InstallStep
			title={isCommand ? "Run this command in your terminal" : setup.title}
		>
			{setup.kind === "config" && (
				<p className="mcp-step-text mc-mono">{setup.filePath}</p>
			)}
			<pre className="connect-agent-code">{code}</pre>
			{setup.kind === "command" ? (
				<ExistingEntryHint removeCommand={setup.removeCommand} />
			) : (
				<p className="mcp-step-text">
					If the file already lists servers, add only the ragson entry. Replace
					a ragson entry that has another address.
				</p>
			)}
			<CopyButton
				text={code}
				label={isCommand ? "Copy command" : "Copy config"}
				variant="primary"
			/>
		</InstallStep>
	);
}

function ManualInstall({ host, mcpUrl }: HostInstallProps) {
	const installUrl = host.installLink?.(mcpUrl);
	return (
		<ol className="mcp-steps connect-agent-steps">
			{installUrl ? (
				<LinkSetup host={host} mcpUrl={mcpUrl} installUrl={installUrl} />
			) : (
				<CodeSetup host={host} mcpUrl={mcpUrl} />
			)}
			<InstallStep title={host.reload.title}>
				<p className="mcp-step-text">{host.reload.text}</p>
			</InstallStep>
			<TestStep
				title="Test the connection"
				lead={`Paste this in ${host.label}. It only reads.`}
			/>
		</ol>
	);
}

function PromptInstall({ host, mcpUrl }: HostInstallProps) {
	const prompt = installPromptOf(host, mcpUrl);
	return (
		<ol className="mcp-steps connect-agent-steps">
			<InstallStep title={`Paste this prompt in ${host.label}`}>
				<pre className="connect-agent-code connect-agent-prompt scroll-visible">
					{prompt}
				</pre>
				<CopyButton text={prompt} label="Copy prompt" variant="primary" />
			</InstallStep>
			<InstallStep title="Approve what it asks">
				<p className="mcp-step-text">
					Your agent can ask before it{" "}
					{host.setup.kind === "command"
						? "runs the command"
						: "changes its config"}
					. It adds Ragson and checks the server.
				</p>
			</InstallStep>
			<TestStep
				title={host.reload.title}
				lead={`${host.reload.text} If the test did not run yet, paste this there. It only reads.`}
			/>
		</ol>
	);
}

interface AgentInstallProps extends HostInstallProps {
	way: InstallWay;
	onWayChange: (way: InstallWay) => void;
}

/** Two ways to the same result: the user adds Ragson, or the agent adds it to itself. */
export function AgentInstall({
	host,
	mcpUrl,
	way,
	onWayChange,
}: AgentInstallProps) {
	const { icon: ManualIcon, label: manualLabel } = manualWayOf(host);
	return (
		<TabsPrimitive.Root
			value={host.installsFromPrompt ? way : "manual"}
			onValueChange={(value) => {
				if (isInstallWay(value)) onWayChange(value);
			}}
			className="mcp-tabs"
		>
			<div className="mc-stack">
				<TabsPrimitive.List
					className="view-tabs view-tabs-line"
					aria-label="How to add Ragson"
				>
					<TabsPrimitive.Trigger value="manual" className="view-tab">
						<ManualIcon size={14} aria-hidden="true" />
						{manualLabel}
					</TabsPrimitive.Trigger>
					<TabsPrimitive.Trigger
						value="prompt"
						className="view-tab"
						disabled={!host.installsFromPrompt}
					>
						<MessageSquareIcon size={14} aria-hidden="true" />
						Start with a prompt
					</TabsPrimitive.Trigger>
				</TabsPrimitive.List>
				{!host.installsFromPrompt && (
					<p className="mcp-step-text">
						{host.label} cannot change its own config, so it cannot install
						Ragson from a prompt.
					</p>
				)}
			</div>
			<TabsPrimitive.Content value="manual" className="mcp-tab">
				<ManualInstall host={host} mcpUrl={mcpUrl} />
			</TabsPrimitive.Content>
			<TabsPrimitive.Content value="prompt" className="mcp-tab">
				<PromptInstall host={host} mcpUrl={mcpUrl} />
			</TabsPrimitive.Content>
		</TabsPrimitive.Root>
	);
}
