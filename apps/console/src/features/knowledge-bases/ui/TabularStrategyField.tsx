import { useId } from "react";
import { LoopLabel } from "@/shared/ui/explainer/LoopCard";
import { Table2Icon } from "@/shared/ui/icons";
import { Label } from "@/shared/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import type { TabularStrategy } from "../model/knowledge-base-draft-types";
import {
	TABULAR_STRATEGY_COPY,
	TABULAR_STRATEGY_ORDER,
} from "../model/tabular-strategy";
import { INDEX_LOOPS } from "./index-loops";

interface TabularStrategyFieldProps {
	value: TabularStrategy;
	onChange: (tabularStrategy: TabularStrategy) => void;
}

/** How one index reads the spreadsheets of its knowledge base. */
export function TabularStrategyField({
	value,
	onChange,
}: TabularStrategyFieldProps) {
	const fieldId = useId();
	return (
		<div className="field">
			<LoopLabel loop={INDEX_LOOPS.tables}>
				<Label htmlFor={fieldId} icon={Table2Icon}>
					Tables
				</Label>
			</LoopLabel>
			<Select
				value={value}
				onValueChange={(chosen) =>
					onChange(
						TABULAR_STRATEGY_ORDER.find((strategy) => strategy === chosen) ??
							value,
					)
				}
			>
				<SelectTrigger id={fieldId}>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					{TABULAR_STRATEGY_ORDER.map((strategy) => (
						<SelectItem key={strategy} value={strategy}>
							{TABULAR_STRATEGY_COPY[strategy].label}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
			<p className="hint">{TABULAR_STRATEGY_COPY[value].chunkingNote}</p>
		</div>
	);
}
