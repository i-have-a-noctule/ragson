import { Info, List, Tags } from "lucide-react";
import { formatInt } from "@/shared/lib/format";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import type { TestPlan } from "../model/dataset-types";
import { QUERY_TYPES } from "../model/query-types";

export function TestPlanTable({ plan }: { plan: TestPlan }) {
	return (
		<Table className="history-table" containerClassName="table-scroll-capped">
			<caption className="sr-only">
				Planned query types with their counts and reasons
			</caption>
			<TableHeader>
				<TableRow>
					<TableHead scope="col" icon={Tags}>
						Query type
					</TableHead>
					<TableHead scope="col" icon={List}>
						Cases
					</TableHead>
					<TableHead scope="col" icon={Info}>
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
								{quota.rationale || (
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
