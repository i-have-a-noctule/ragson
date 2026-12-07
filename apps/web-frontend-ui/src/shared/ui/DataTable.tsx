import { Link, type LinkProps } from "@tanstack/react-router";
import {
	ArrowDown,
	ArrowUp,
	Check,
	ChevronRight,
	type LucideIcon,
	X,
} from "lucide-react";
import { type ChangeEvent, type ReactNode, useState } from "react";
import {
	keysBetween,
	nextSort,
	type SortDirection,
	type SortValue,
	selectionState,
	sortRows,
	type TableSort,
	withKeys,
} from "@/shared/lib/data-table";
import { formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";

export interface DataTableColumn<Row> {
	id: string;
	header: string;
	icon?: LucideIcon;
	/** Numbers, counts and dates line up on the right. */
	align?: "end";
	/** A column people compare sorts by this value. */
	sortValue?: (row: Row) => SortValue;
	/** The first click sorts this way: names ascending, counts and dates descending. */
	firstDirection?: SortDirection;
	/** This column takes the width the others leave and cuts long text, so the row actions stay on screen. */
	fill?: boolean;
	cell: (row: Row) => ReactNode;
}

export interface DataTableSelection<Row> {
	/** Rows that cannot take the bulk actions (a built-in record) show a disabled checkbox. */
	isSelectable?: (row: Row) => boolean;
	unselectableReason?: string;
	/** The bulk actions in the selection bar, heaviest last. Call `clear` once an action is done. */
	actions: (selectedRows: Row[], clear: () => void) => ReactNode;
}

interface DataTableProps<Row> {
	/** Names the table for screen readers, for example "Testsets". */
	label: string;
	columns: DataTableColumn<Row>[];
	rows: Row[] | undefined;
	rowKey: (row: Row) => string;
	/** Names a row in its checkbox and actions, for example the testset name. */
	rowLabel: (row: Row) => string;
	status: "pending" | "error" | "success";
	errorMessage?: string;
	onRetry?: () => void;
	/** What shows when the list is empty: an EmptyState with the action that fills it. */
	empty: ReactNode;
	/** The left of the toolbar when nothing is selected: a hint, a search or filters. */
	toolbar?: ReactNode;
	/** The count on the right of the toolbar, for example "6 testsets". */
	summary?: ReactNode;
	/** The actions of one row, as text buttons and icon buttons only. */
	rowActions?: (row: Row) => ReactNode;
	selection?: DataTableSelection<Row>;
	initialSort?: TableSort;
}

const SKELETON_ROWS = ["first", "second", "third", "fourth"];

function SelectBox({
	label,
	checked,
	indeterminate = false,
	disabled = false,
	title,
	onToggle,
}: {
	label: string;
	checked: boolean;
	indeterminate?: boolean;
	disabled?: boolean;
	title?: string;
	onToggle: (checked: boolean, isRange: boolean) => void;
}) {
	return (
		<label
			className="check-row data-table-check"
			title={title}
			// Shift-click selects a range of rows; without this the browser also selects their text.
			onMouseDown={(event) => {
				if (event.shiftKey) event.preventDefault();
			}}
		>
			<input
				ref={(element) => {
					if (element) element.indeterminate = indeterminate;
				}}
				type="checkbox"
				checked={checked}
				disabled={disabled}
				// React fires a checkbox change from its click, so the native event carries Shift.
				onChange={(event: ChangeEvent<HTMLInputElement>) =>
					onToggle(
						event.target.checked,
						event.nativeEvent instanceof MouseEvent &&
							event.nativeEvent.shiftKey,
					)
				}
			/>
			<span className="check-box" aria-hidden="true">
				{indeterminate ? (
					<span className="check-dash" />
				) : (
					<Check strokeWidth={3} />
				)}
			</span>
			<span className="sr-only">{label}</span>
		</label>
	);
}

function SortHeader<Row>({
	column,
	sort,
	onSort,
}: {
	column: DataTableColumn<Row>;
	sort: TableSort | null;
	onSort: () => void;
}) {
	const Icon = column.icon;
	const isSorted = sort?.columnId === column.id;
	const Arrow =
		isSorted && sort.direction === "descending" ? ArrowDown : ArrowUp;
	return (
		<th
			scope="col"
			data-align={column.align}
			data-fill={column.fill || undefined}
			aria-sort={isSorted ? sort.direction : undefined}
		>
			{column.sortValue ? (
				<button type="button" className="data-table-sort" onClick={onSort}>
					{Icon && <Icon aria-hidden="true" />}
					{column.header}
					<Arrow className="data-table-sort-arrow" aria-hidden="true" />
				</button>
			) : (
				<span className="th-label">
					{Icon && <Icon aria-hidden="true" />}
					{column.header}
				</span>
			)}
		</th>
	);
}

/**
 * The official table of the console (DESIGN.md section 7, "Data table"): one data canvas with a
 * toolbar that turns into the selection bar, sortable column headers, and the loading, empty and
 * error states inside it. Selection is on only where a real bulk action exists.
 */
export function DataTable<Row>({
	label,
	columns,
	rows,
	rowKey,
	rowLabel,
	status,
	errorMessage,
	onRetry,
	empty,
	toolbar,
	summary,
	rowActions,
	selection,
	initialSort,
}: DataTableProps<Row>) {
	const [sort, setSort] = useState<TableSort | null>(initialSort ?? null);
	const [chosenKeys, setChosenKeys] = useState<string[]>([]);
	const [anchorKey, setAnchorKey] = useState<string | null>(null);

	const sortColumn = columns.find((column) => column.id === sort?.columnId);
	const shownRows =
		rows && sort && sortColumn?.sortValue
			? sortRows(rows, sortColumn.sortValue, sort.direction)
			: (rows ?? []);
	const isSelectable = (row: Row) => selection?.isSelectable?.(row) ?? true;
	const selectableKeys = shownRows.filter(isSelectable).map(rowKey);
	// A deleted or filtered row leaves the selection by itself.
	const selectedKeys = chosenKeys.filter((key) => selectableKeys.includes(key));
	const selectedRows = shownRows.filter((row) =>
		selectedKeys.includes(rowKey(row)),
	);
	const allState = selectionState(selectedKeys, selectableKeys);
	const clear = () => setChosenKeys([]);
	const columnCount =
		columns.length + (selection ? 1 : 0) + (rowActions ? 1 : 0);
	const isReady = status === "success" && shownRows.length > 0;

	const toggleRow = (key: string, checked: boolean, isRange: boolean) => {
		const keys =
			isRange && anchorKey
				? keysBetween(selectableKeys, anchorKey, key)
				: [key];
		setChosenKeys(withKeys(selectedKeys, keys, checked));
		setAnchorKey(key);
	};

	const bar =
		selection && selectedRows.length > 0 ? (
			<div
				className="data-table-bar"
				data-selecting=""
				role="toolbar"
				aria-label={`Selected ${label.toLowerCase()}`}
			>
				<span className="data-table-selected">
					<span className="metric-value">{formatInt(selectedRows.length)}</span>{" "}
					selected
				</span>
				<div className="data-table-bar-actions">
					<Button type="button" variant="quiet" onClick={clear}>
						<X size={14} aria-hidden="true" />
						Clear
					</Button>
					{selection.actions(selectedRows, clear)}
				</div>
			</div>
		) : toolbar || summary ? (
			<div className="data-table-bar">
				{toolbar}
				{summary && <span className="data-table-summary">{summary}</span>}
			</div>
		) : null;

	return (
		<div className="data-table">
			{bar}
			<div className="data-table-scroll scroll-visible">
				<table aria-label={label} aria-busy={status === "pending" || undefined}>
					<thead>
						<tr>
							{selection && (
								<th scope="col" className="data-table-select">
									<SelectBox
										label={`Select every row of ${label.toLowerCase()}`}
										checked={allState === "all"}
										indeterminate={allState === "some"}
										disabled={!isReady || selectableKeys.length === 0}
										onToggle={(checked) =>
											setChosenKeys(checked ? selectableKeys : [])
										}
									/>
								</th>
							)}
							{columns.map((column) => (
								<SortHeader
									key={column.id}
									column={column}
									sort={sort}
									onSort={() =>
										setSort(
											nextSort(
												sort,
												column.id,
												column.firstDirection ??
													(column.align === "end" ? "descending" : "ascending"),
											),
										)
									}
								/>
							))}
							{rowActions && (
								<th scope="col" className="data-table-actions">
									<span className="sr-only">Actions</span>
								</th>
							)}
						</tr>
					</thead>
					<tbody>
						{status === "pending" &&
							SKELETON_ROWS.map((skeletonKey) => (
								<tr key={skeletonKey} className="data-table-state-row">
									{Array.from({ length: columnCount }, (_, position) => (
										<td
											key={`${skeletonKey}-${columns[position]?.id ?? position}`}
										>
											<span className="skeleton data-table-skeleton" />
										</td>
									))}
								</tr>
							))}
						{status === "error" && (
							<tr className="data-table-state-row">
								<td colSpan={columnCount}>
									<Alert>
										<span>{errorMessage}</span>
										{onRetry && (
											<Button type="button" variant="quiet" onClick={onRetry}>
												Try again
											</Button>
										)}
									</Alert>
								</td>
							</tr>
						)}
						{status === "success" && shownRows.length === 0 && (
							<tr className="data-table-state-row">
								<td colSpan={columnCount}>{empty}</td>
							</tr>
						)}
						{isReady &&
							shownRows.map((row) => {
								const key = rowKey(row);
								const isSelected = selectedKeys.includes(key);
								const canSelect = isSelectable(row);
								return (
									<tr
										key={key}
										aria-selected={selection ? isSelected : undefined}
									>
										{selection && (
											<td className="data-table-select">
												<SelectBox
													label={`Select ${rowLabel(row)}`}
													checked={isSelected}
													disabled={!canSelect}
													title={
														canSelect ? undefined : selection.unselectableReason
													}
													onToggle={(checked, isRange) =>
														toggleRow(key, checked, isRange)
													}
												/>
											</td>
										)}
										{columns.map((column) => (
											<td
												key={column.id}
												data-align={column.align}
												data-fill={column.fill || undefined}
											>
												{column.cell(row)}
											</td>
										))}
										{rowActions && (
											<td className="data-table-actions">{rowActions(row)}</td>
										)}
									</tr>
								);
							})}
					</tbody>
				</table>
			</div>
		</div>
	);
}

/** The name of a row that opens its level 2 screen: strong text with a chevron, so it reads as a link. */
export function DataTableRowLink({
	children,
	...link
}: Omit<LinkProps, "children"> & { children: ReactNode }) {
	return (
		<Link className="data-table-link" {...link}>
			<span className="data-table-link-text">{children}</span>
			<ChevronRight aria-hidden="true" />
		</Link>
	);
}
