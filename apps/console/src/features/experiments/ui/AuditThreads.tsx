import { useState } from "react";
import type { AuditItem, StageFlow, Thread } from "../model/run-audit";
import { formatAmount } from "../model/run-audit";

const ROW_HEIGHT = 40;
// The grid of a column gives its heading a full row, so the lines start one row down too.
const HEAD_HEIGHT = ROW_HEIGHT;
const GUTTER_WIDTH = 96;
const CURVE_HANDLE = 48;
const STUB_LENGTH = 32;

interface AuditThreadsProps {
	flow: StageFlow;
}

const rowCenter = (position: number) =>
	HEAD_HEIGHT + position * ROW_HEIGHT + ROW_HEIGHT / 2;

function ThreadItem({
	item,
	isFocused,
	isDimmed,
	isDropped,
	onFocus,
}: {
	item: AuditItem;
	isFocused: boolean;
	isDimmed: boolean;
	isDropped: boolean;
	onFocus: (itemId: string) => void;
}) {
	return (
		<button
			type="button"
			className="audit-thread-item"
			data-focused={isFocused || undefined}
			data-dimmed={isDimmed || undefined}
			data-dropped={isDropped || undefined}
			aria-pressed={isFocused}
			title={item.label}
			onClick={() => onFocus(item.id)}
		>
			<span className="audit-thread-label">{item.label}</span>
			{item.detail && (
				<span className="audit-thread-detail">{item.detail}</span>
			)}
		</button>
	);
}

/** The input and the output of one step, joined by one thread per item that moves between them. */
export function AuditThreads({ flow }: AuditThreadsProps) {
	const [focusedId, setFocusedId] = useState<string | null>(null);
	const droppedTop =
		HEAD_HEIGHT + flow.output.length * ROW_HEIGHT + HEAD_HEIGHT;
	const droppedCenter = (position: number) =>
		droppedTop + position * ROW_HEIGHT + ROW_HEIGHT / 2;
	const height =
		Math.max(
			HEAD_HEIGHT + flow.input.length * ROW_HEIGHT,
			flow.dropped.length > 0
				? droppedTop + flow.dropped.length * ROW_HEIGHT
				: HEAD_HEIGHT + flow.output.length * ROW_HEIGHT,
		) + 2;

	const pathOf = (thread: Thread) => {
		const toY =
			thread.to === null
				? null
				: thread.toDropped
					? droppedCenter(thread.to)
					: rowCenter(thread.to);
		if (thread.from === null && toY !== null)
			return `M${GUTTER_WIDTH - STUB_LENGTH},${toY} L${GUTTER_WIDTH},${toY}`;
		const fromY = rowCenter(thread.from ?? 0);
		if (toY === null) return `M0,${fromY} L${STUB_LENGTH},${fromY}`;
		return `M0,${fromY} C${CURVE_HANDLE},${fromY} ${GUTTER_WIDTH - CURVE_HANDLE},${toY} ${GUTTER_WIDTH},${toY}`;
	};

	const toggleFocus = (itemId: string) =>
		setFocusedId((current) => (current === itemId ? null : itemId));
	const focused =
		[...flow.input, ...flow.output, ...flow.dropped].find(
			(item) => item.id === focusedId,
		) ?? null;
	const itemProps = (item: AuditItem) => ({
		item,
		isFocused: item.id === focusedId,
		isDimmed: focusedId !== null && item.id !== focusedId,
		onFocus: toggleFocus,
	});

	return (
		<div className="audit-threads-block">
			<div
				className="audit-threads"
				style={{ "--thread-row": `${ROW_HEIGHT}px` }}
			>
				<div className="audit-thread-column">
					<span className="audit-thread-head">
						Input · {formatAmount(flow.input.length, flow.inputUnit)}
					</span>
					{flow.input.map((item) => (
						<ThreadItem
							key={`in:${item.id}`}
							{...itemProps(item)}
							isDropped={false}
						/>
					))}
				</div>
				<svg
					className="audit-thread-lines"
					width="100%"
					height={height}
					viewBox={`0 0 ${GUTTER_WIDTH} ${height}`}
					preserveAspectRatio="none"
					aria-hidden="true"
				>
					{flow.threads.map((thread) => (
						<path
							key={thread.key}
							d={pathOf(thread)}
							data-kind={thread.kind}
							data-dimmed={
								(focusedId !== null && thread.itemId !== focusedId) || undefined
							}
							vectorEffect="non-scaling-stroke"
						/>
					))}
				</svg>
				<div className="audit-thread-column">
					<span className="audit-thread-head">
						Output · {formatAmount(flow.output.length, flow.outputUnit)}
					</span>
					{flow.output.map((item) => (
						<ThreadItem
							key={`out:${item.id}`}
							{...itemProps(item)}
							isDropped={false}
						/>
					))}
					{flow.dropped.length > 0 && (
						<>
							<span className="audit-thread-head">
								{flow.droppedLabel} · {flow.dropped.length}
							</span>
							{flow.dropped.map((item) => (
								<ThreadItem
									key={`drop:${item.id}`}
									{...itemProps(item)}
									isDropped
								/>
							))}
						</>
					)}
				</div>
			</div>
			{focused?.passage && (
				<div className="audit-thread-focus">
					<span className="mc-mono">{focused.passage.concept_path}</span>
					<p>{focused.passage.text}</p>
				</div>
			)}
		</div>
	);
}
