/** Some hosts refuse to add a name twice and keep the old address, so the call goes to another Ragson. */
export function ExistingEntryHint({
	removeCommand,
}: {
	removeCommand: string;
}) {
	return (
		<p className="mcp-step-text">
			If it says that ragson already exists, run <code>{removeCommand}</code>{" "}
			first. The old entry can point to another Ragson.
		</p>
	);
}
