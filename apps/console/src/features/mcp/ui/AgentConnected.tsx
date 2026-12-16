import { Link } from "@tanstack/react-router";
import { Button } from "@/shared/ui/button";
import { CopyPromptButton } from "@/shared/ui/CopyPromptButton";
import { ArrowRightIcon } from "@/shared/ui/icons";
import { FIRST_PROMPTS } from "../model/example-prompts";

export function AgentConnected() {
	return (
		<>
			<ul className="connect-agent-prompts connect-agent-body scroll-visible">
				{FIRST_PROMPTS.map(({ text, icon: Icon, need }) => (
					<li key={text}>
						<Icon size={16} aria-hidden="true" />
						<div>
							<p className="mcp-prompt-text">{text}</p>
							{need && <p className="mcp-step-text">{need}</p>}
							<CopyPromptButton prompt={text} />
						</div>
					</li>
				))}
			</ul>
			<div className="connect-agent-actions">
				<Button asChild variant="primary">
					<Link to="/experiments">
						Open the console
						<ArrowRightIcon size={16} aria-hidden="true" />
					</Link>
				</Button>
			</div>
		</>
	);
}
