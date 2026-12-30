import { CodeSnippet } from "@/shared/ui/CodeSnippet";
import { SETUP_PATH } from "../model/auth-redirect";

const SHOW_LINK_COMMAND = "docker compose logs server";

/** What `/setup` shows without its link: where the link is, because nothing else creates the admin. */
export function SetupLinkSteps() {
	return (
		<ol className="setup-link-steps">
			<li>
				<p>Go to the terminal where you started Ragson and find this link:</p>
				<code className="setup-link-example">
					{`${window.location.origin}${SETUP_PATH}#token=…`}
				</code>
			</li>
			<li>
				<p>
					If you do not see the link, run this command in the Ragson folder. Use
					the last link that it shows.
				</p>
				<CodeSnippet code={SHOW_LINK_COMMAND} label="Command" />
			</li>
			<li>
				<p>Open the link, then choose a username and a password.</p>
			</li>
		</ol>
	);
}
