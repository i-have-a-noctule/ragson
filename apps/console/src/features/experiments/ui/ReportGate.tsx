import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { isRetryable, messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { RotateCcwIcon } from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";

/** Renders its children with the loaded data, else the brand loader or the error with Try again. */
export function ReportGate<Report>({
	query,
	label,
	children,
}: {
	query: UseQueryResult<Report>;
	label: string;
	children: (report: Report) => ReactNode;
}) {
	if (query.data !== undefined) return children(query.data);
	if (query.isPending) return <Loader motion="duel" label={label} />;
	return (
		<Alert>
			<span>{messageOf(query.error, "Could not load these results.")}</span>
			{isRetryable(query.error) && (
				<Button
					type="button"
					variant="quiet"
					onClick={() => void query.refetch()}
				>
					<RotateCcwIcon size={14} aria-hidden="true" />
					Try again
				</Button>
			)}
		</Alert>
	);
}
