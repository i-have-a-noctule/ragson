import { useHoldsSpreadsheet } from "@/features/knowledge-bases";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { PlusIcon } from "@/shared/ui/icons";

interface TableToolNoticeProps {
	knowledgeBaseId: string;
	/** The name of the architecture that queries tables, from the catalog. */
	strategyLabel: string;
	onAdd: () => void;
}

/** Offers the one architecture that can calculate over the rows of a table. */
export function TableToolNotice({
	knowledgeBaseId,
	strategyLabel,
	onAdd,
}: TableToolNoticeProps) {
	const holdsSpreadsheet = useHoldsSpreadsheet(knowledgeBaseId);
	if (!holdsSpreadsheet) return null;
	return (
		<Alert tone="notice">
			<strong>This knowledge base has spreadsheets</strong>
			<span>
				Only {strategyLabel} can count, sum and filter their rows with SQL.
			</span>
			<Button type="button" variant="secondary" onClick={onAdd}>
				<PlusIcon size={14} aria-hidden="true" />
				Add {strategyLabel}
			</Button>
		</Alert>
	);
}
