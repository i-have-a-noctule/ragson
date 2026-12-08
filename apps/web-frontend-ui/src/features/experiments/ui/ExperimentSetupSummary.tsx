import { useQuery } from "@tanstack/react-query";
import {
	Activity,
	Cpu,
	Database,
	Hash,
	Layers,
	type LucideIcon,
	Scale,
	Target,
} from "lucide-react";
import { indexesOfEveryEmbeddingModelQueryOptions } from "@/features/knowledge-bases";
import { testsetQueryOptions } from "@/features/testsets";
import { formatInt } from "@/shared/lib/format";
import { Panel } from "@/shared/ui/Panel";
import { categoryCountOf, embeddingModelCountOf } from "../model/setup-summary";

interface ExperimentSetupSummaryProps {
	knowledgeBaseId: string | null;
	testsetId: string | null;
	caseCount: number;
	judgeModel: string | null;
	parallelRuns: number | null;
}

/** What the setup fixes for every contender, read from the API as the choices change. */
export function ExperimentSetupSummary({
	knowledgeBaseId,
	testsetId,
	caseCount,
	judgeModel,
	parallelRuns,
}: ExperimentSetupSummaryProps) {
	const indexes = useQuery({
		...indexesOfEveryEmbeddingModelQueryOptions(knowledgeBaseId ?? ""),
		enabled: knowledgeBaseId !== null,
	});
	const testset = useQuery({
		...testsetQueryOptions(testsetId ?? ""),
		enabled: testsetId !== null,
	});
	const readyIndexes = indexes.data?.filter(
		(index) => index.status === "ready",
	);
	return (
		<Panel
			icon={Target}
			title="What every contender gets"
			titleId="experiment-setup-summary-title"
			className="experiment-setup-summary"
		>
			{knowledgeBaseId === null ? (
				<p className="hint">
					Choose a knowledge base to see what the contenders run on.
				</p>
			) : (
				<dl className="setup-summary-facts" aria-live="polite">
					{testsetId !== null && (
						<SummaryFact
							icon={Database}
							label="Questions"
							value={formatInt(caseCount)}
						/>
					)}
					{testsetId !== null && !testset.isError && (
						<SummaryFact
							icon={Hash}
							label="Categories"
							value={
								testset.data
									? formatInt(categoryCountOf(testset.data.cases))
									: null
							}
						/>
					)}
					{!indexes.isError && (
						<SummaryFact
							icon={Layers}
							label="Indexes to choose from"
							value={readyIndexes ? formatInt(readyIndexes.length) : null}
						/>
					)}
					{!indexes.isError && (
						<SummaryFact
							icon={Cpu}
							label="Embedding models"
							value={
								readyIndexes
									? formatInt(embeddingModelCountOf(readyIndexes))
									: null
							}
						/>
					)}
					{judgeModel && (
						<SummaryFact icon={Scale} label="Judge" value={judgeModel} />
					)}
					{parallelRuns !== null && (
						<SummaryFact
							icon={Activity}
							label="Runs at the same time"
							value={formatInt(parallelRuns)}
						/>
					)}
				</dl>
			)}
			<p className="hint">
				You add the contenders in the next step. Each one picks one of these
				indexes and its own settings.
			</p>
		</Panel>
	);
}

function SummaryFact({
	icon: Icon,
	label,
	value,
}: {
	icon: LucideIcon;
	label: string;
	/** Null while the API has not answered: a skeleton, never a guessed number. */
	value: string | null;
}) {
	return (
		<div className="setup-summary-fact">
			<dt>
				<Icon aria-hidden="true" />
				{label}
			</dt>
			<dd className="mc-mono">
				{value ?? <span className="skeleton setup-summary-skeleton" />}
			</dd>
		</div>
	);
}
