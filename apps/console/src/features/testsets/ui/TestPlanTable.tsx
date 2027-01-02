import { formatInt } from "@/shared/lib/format";
import { InfoIcon, ListIcon, TagsIcon } from "@/shared/ui/icons";
import { Markdown } from "@/shared/ui/Markdown";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import { QUERY_TYPES } from "../model/query-types";
import type { TestPlan } from "../model/testset-types";

export function TestPlanTable({ plan }: { plan: TestPlan }) {
	return (
		<Table className="history-table" containerClassName="table-scroll-capped">
			<caption className="sr-only">
				Planned query types with their counts and reasons
			</caption>
			<TableHeader>
				<TableRow>
					<TableHead scope="col" icon={TagsIcon}>
						Query type
					</TableHead>
					<TableHead scope="col" icon={ListIcon}>
						Planned cases
					</TableHead>
					<TableHead scope="col" icon={InfoIcon}>
						Why
					</TableHead>
				</TableRow>
			</TableHeader>
			<TableBody>
				{plan.quotas.map((quota) => (
					<TableRow key={quota.query_type}>
						<TableHead scope="row" className="history-question">
							{QUERY_TYPES[quota.query_type].label}
							<span className="hint">
								{QUERY_TYPES[quota.query_type].tests}
							</span>
						</TableHead>
						<TableCell>{formatInt(quota.count)}</TableCell>
						<TableCell>
							<span
								className="case-text test-plan-why"
								title={quota.rationale || undefined}
							>
								{quota.rationale ? (
									<Markdown text={quota.rationale} isInline />
								) : (
									<span className="muted">No reason given</span>
								)}
							</span>
						</TableCell>
					</TableRow>
				))}
			</TableBody>
		</Table>
	);
}
