import { Alert } from "@/shared/ui/Alert";
import { CodeSnippet } from "@/shared/ui/CodeSnippet";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import type { ToolCallResult, ToolCallView } from "../model/tool-calls";

/** What the model asked a tool for, and what it got: the query, then its rows or its error. */
export function ToolCallDetail({ call }: { call: ToolCallView }) {
	return (
		<div className="tool-call-detail">
			{call.request && (
				<div className="tool-call-part">
					<span className="mc-sub">{call.request.label}</span>
					<CodeSnippet code={call.request.text} label={call.request.label} />
				</div>
			)}
			{call.error && (
				<Alert announces={false}>
					<strong>This tool call failed</strong>
					<span className="tool-call-error">{call.error}</span>
				</Alert>
			)}
			{call.result && (
				<div className="tool-call-part">
					<span className="mc-sub">Result</span>
					<QueryResult result={call.result} />
				</div>
			)}
		</div>
	);
}

function QueryResult({ result }: { result: ToolCallResult }) {
	if (result.kind === "text")
		return (
			<>
				{result.text && (
					<pre className="prompt-text scroll-visible">{result.text}</pre>
				)}
				{result.isCut && (
					<p className="hint">
						The audit saves only the start of a long result. The model read the
						rest.
					</p>
				)}
			</>
		);
	return (
		<>
			<Table>
				<TableHeader>
					<TableRow>
						{result.columns.map((column, position) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: two columns of a query can share a name.
							<TableHead key={position} scope="col">
								{column}
							</TableHead>
						))}
					</TableRow>
				</TableHeader>
				<TableBody>
					{result.rows.map((row, rowPosition) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: the rows of a saved result never move.
						<TableRow key={rowPosition}>
							{row.map((cell, position) => (
								// biome-ignore lint/suspicious/noArrayIndexKey: a cell has only its column.
								<TableCell key={position}>{cell}</TableCell>
							))}
						</TableRow>
					))}
				</TableBody>
			</Table>
			{result.note && <p className="hint">{result.note}</p>}
		</>
	);
}
