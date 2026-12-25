import { useEffect, useRef, useState } from "react";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { IconButton } from "@/shared/ui/IconButton";
import {
	BoxesIcon,
	CoinsIcon,
	PlusIcon,
	TagIcon,
	TrashIcon,
} from "@/shared/ui/icons";
import { Input } from "@/shared/ui/input";
import { Section } from "@/shared/ui/Section";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import {
	type CompatibleModelRow,
	emptyModelRow,
	MODEL_USE_LABELS,
	type ModelRowProblem,
	type ModelUse,
	PRICE_KINDS,
	PRICE_LABELS,
} from "../model/compatible-models";

interface CompatibleModelsEditorProps {
	rows: readonly CompatibleModelRow[];
	/** The types this provider serves; with one, the type column is left out. */
	uses: readonly ModelUse[];
	/** Why the rows cannot be saved, or null. */
	problem: ModelRowProblem | null;
	onChange: (rows: CompatibleModelRow[]) => void;
}

const modelIdInputId = (rowId: string) => `compatible-model-${rowId}`;

/** The models that a compatible endpoint serves, one row each with its type and prices. */
export function CompatibleModelsEditor({
	rows,
	uses,
	problem,
	onChange,
}: CompatibleModelsEditorProps) {
	const [addedRowId, setAddedRowId] = useState<string | null>(null);
	const addedCount = useRef(0);
	const addButtonRef = useRef<HTMLButtonElement>(null);
	const hasTypeChoice = uses.length > 1;

	useEffect(() => {
		if (addedRowId)
			document.getElementById(modelIdInputId(addedRowId))?.focus();
	}, [addedRowId]);

	const addRow = () => {
		addedCount.current += 1;
		const rowId = `added:${addedCount.current}`;
		onChange([...rows, emptyModelRow(rowId, rows.at(-1)?.use ?? uses[0])]);
		setAddedRowId(rowId);
	};
	const changeRow = (changed: CompatibleModelRow) =>
		onChange(rows.map((row) => (row.rowId === changed.rowId ? changed : row)));
	const removeRow = (rowId: string) => {
		onChange(rows.filter((row) => row.rowId !== rowId));
		addButtonRef.current?.focus();
	};

	return (
		<Section
			icon={BoxesIcon}
			title="Models (optional)"
			titleId="compatible-models-title"
			aside={
				<Button
					ref={addButtonRef}
					type="button"
					variant="text"
					onClick={addRow}
				>
					<PlusIcon size={14} aria-hidden="true" />
					Add model
				</Button>
			}
		>
			<p className="hint">
				The model ids this endpoint serves.{" "}
				{hasTypeChoice
					? "The first one of each type answers the connection test."
					: "The first one answers the connection test."}{" "}
				Prices are in USD per million tokens and optional. An empty cache price
				uses the input price; without an input or output price, the cost can
				stay unknown.
			</p>
			{problem && <Alert>{problem.message}</Alert>}
			{rows.length > 0 && (
				<Table
					className="compatible-models"
					containerClassName="table-scroll-capped"
					aria-labelledby="compatible-models-title"
				>
					<TableHeader>
						<TableRow>
							<TableHead icon={BoxesIcon}>Model id</TableHead>
							{hasTypeChoice && (
								<TableHead className="compatible-model-type" icon={TagIcon}>
									Type
								</TableHead>
							)}
							{PRICE_KINDS.map((kind) => (
								<TableHead
									key={kind}
									className="compatible-model-price"
									icon={CoinsIcon}
								>
									{PRICE_LABELS[kind]}
								</TableHead>
							))}
							<TableHead className="compatible-model-remove">
								<span className="sr-only">Remove</span>
							</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{rows.map((row, position) => {
							const invalidField =
								problem?.rowId === row.rowId ? problem.field : null;
							const rowName = row.modelId.trim() || `model ${position + 1}`;
							return (
								<TableRow key={row.rowId}>
									<TableCell>
										<Input
											id={modelIdInputId(row.rowId)}
											value={row.modelId}
											placeholder="glm-5.4"
											spellCheck={false}
											autoComplete="off"
											aria-invalid={invalidField === "modelId" || undefined}
											aria-label={`Id of model ${position + 1}`}
											onChange={(event) =>
												changeRow({ ...row, modelId: event.target.value })
											}
										/>
									</TableCell>
									{hasTypeChoice && (
										<TableCell className="compatible-model-type">
											<Select
												value={row.use ?? ""}
												onValueChange={(value) =>
													changeRow({
														...row,
														use: uses.find((use) => use === value) ?? null,
													})
												}
											>
												<SelectTrigger
													aria-invalid={invalidField === "use" || undefined}
													aria-label={`Type of ${rowName}`}
												>
													<SelectValue placeholder="Choose a type" />
												</SelectTrigger>
												<SelectContent>
													{uses.map((use) => (
														<SelectItem key={use} value={use}>
															{MODEL_USE_LABELS[use]}
														</SelectItem>
													))}
												</SelectContent>
											</Select>
										</TableCell>
									)}
									{PRICE_KINDS.map((kind) => (
										<TableCell key={kind}>
											<Input
												value={row.prices[kind]}
												inputMode="decimal"
												autoComplete="off"
												aria-invalid={invalidField === kind || undefined}
												aria-label={`${PRICE_LABELS[kind]} price of ${rowName}`}
												onChange={(event) =>
													changeRow({
														...row,
														prices: {
															...row.prices,
															[kind]: event.target.value,
														},
													})
												}
											/>
										</TableCell>
									))}
									<TableCell>
										<IconButton
											icon={TrashIcon}
											label={`Remove ${rowName}`}
											onClick={() => removeRow(row.rowId)}
										/>
									</TableCell>
								</TableRow>
							);
						})}
					</TableBody>
				</Table>
			)}
		</Section>
	);
}
