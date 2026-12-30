/** The audit of one answer: the run as a metro line beside the step it has open, as RunAuditPage of the console shows it. */
import * as R from "../../data/sample-results";
import { clamp, esc, icon } from "../kit";
import * as P from "./parts";

const ROW = 76;
const FIRST_X = 22;
const BRANCH = 36;
const THREAD = { row: 40, head: 40, gutter: 96, curve: 40, stub: 26 };

/** Stations in the order of the run; stages that run at the same time share one row. */
const rowsOf = (stages) =>
	stages.reduce((rows, stage, i) => {
		const isParallel = stage.parallel !== undefined && stages[i - 1]?.parallel === stage.parallel;
		if (isParallel) rows.at(-1).push(i);
		else rows.push([i]);
		return rows;
	}, []);

const clock = (stages, rows, selected) => {
	const segments = rows.map((row) => ({ row, tone: stages[row[0]].tone, time: Math.max(...row.map((i) => stages[i].milliseconds ?? 0)) }));
	const total = segments.reduce((sum, segment) => sum + segment.time, 0);
	const model = segments.filter((segment) => segment.tone === "model").reduce((sum, segment) => sum + segment.time, 0);
	const label = (segment) => `${segment.row.map((i) => stages[i].label).join(" + ")} · ${P.formatStageTime(segment.time)}`;
	return `<div class="audit-clock"><span class="audit-clock-label">${icon("clock", 14)}Run clock · ${P.formatStageTime(total)}</span><div class="audit-clock-bar" role="img" aria-label="${segments.map(label).join(", ")}">${segments.map((segment) => `<span data-tone="${segment.tone}"${segment.row.includes(selected) ? ' data-selected="true"' : ""} style="flex-grow:${Math.max(segment.time, total * 0.004)}" title="${label(segment)}"></span>`).join("")}</div><p class="audit-clock-note">Model calls take ${P.formatPercent(model / total)} of the time</p></div>`;
};

const metro = (stages, selected) => {
	const rows = rowsOf(stages);
	const rail = FIRST_X * 2 + (Math.max(...rows.map((row) => row.length)) - 1) * BRANCH;
	const x = (column) => FIRST_X + column * BRANCH;
	const y = (row) => row * ROW + ROW / 2;
	const lines = rows
		.slice(0, -1)
		.flatMap((row, r) =>
			row.flatMap((_, from) =>
				rows[r + 1].map(
					(next, to) =>
						`<path class="audit-metro-line" data-tone="${stages[next].tone}" d="M${x(from)},${y(r)} C${x(from)},${y(r) + ROW / 2} ${x(to)},${y(r + 1) - ROW / 2} ${x(to)},${y(r + 1)}"/>`,
				),
			),
		);
	const stations = rows.flatMap((row, r) =>
		row.map(
			(i, column) =>
				`${i === selected ? `<circle class="audit-metro-halo" cx="${x(column)}" cy="${y(r)}" r="16"/>` : ""}<circle class="audit-metro-station" data-tone="${stages[i].tone}" cx="${x(column)}" cy="${y(r)}" r="${i === selected ? 9 : 7}"/>`,
		),
	);
	const labels = rows.map(
		(row) =>
			`<div class="audit-metro-row">${row
				.map(
					(i) =>
						`<button type="button" role="option" class="audit-station" aria-selected="${i === selected}" tabindex="${i === selected ? 0 : -1}" data-station="${i}" data-key="station-${i}" ${P.sets({ stage: i, focused: null })}><span class="audit-station-name">${stages[i].label}</span><span class="audit-station-meta"><span>${P.counted(stages[i].sizes.output, stages[i].unitOut)}</span>${stages[i].milliseconds === undefined ? "" : `<span>${P.formatStageTime(stages[i].milliseconds)}</span>`}</span></button>`,
				)
				.join("")}</div>`,
	);
	return `<div class="audit-metro">${clock(stages, rows, selected)}<div class="audit-metro-map" role="listbox" aria-label="Steps of the run" style="--metro-rail:${rail}px"><svg class="audit-metro-lines" width="${rail}" height="${rows.length * ROW}" viewBox="0 0 ${rail} ${rows.length * ROW}" aria-hidden="true">${lines.join("")}${stations.join("")}</svg>${labels.join("")}</div></div>`;
};

/** The input and the output of one step, joined by one thread for each item that moves between them. */
const threads = (stage, focused) => {
	const { input, output, dropped, sizes } = stage;
	const center = (i) => THREAD.head + i * THREAD.row + THREAD.row / 2;
	const droppedTop = THREAD.head + output.length * THREAD.row + THREAD.head;
	const droppedCenter = (i) => droppedTop + i * THREAD.row + THREAD.row / 2;
	const height = Math.max(
		THREAD.head + input.length * THREAD.row,
		dropped.length > 0 ? droppedTop + dropped.length * THREAD.row : THREAD.head + output.length * THREAD.row,
	);
	const curve = (from, to) => `M0,${from} C${THREAD.curve},${from} ${THREAD.gutter - THREAD.curve},${to} ${THREAD.gutter},${to}`;
	const path = (d, kind, id) =>
		`<path d="${d}" data-kind="${kind}"${focused && focused !== id ? ' data-dimmed="true"' : ""} vector-effect="non-scaling-stroke"/>`;
	const place = (list, id) => list.findIndex((item) => item.id === id);
	const isFan = !output.some((item) => place(input, item.id) >= 0);
	const paths = isFan
		? input.length === 1
			? output.map((item, i) => path(curve(center(0), center(i)), stage.kindOf(item.id), item.id))
			: input.map((item, i) => path(curve(center(i), center(0)), stage.kindOf(item.id), item.id))
		: input.map((item, i) => {
				const to = place(output, item.id);
				if (to >= 0) return path(curve(center(i), center(to)), stage.kindOf(item.id), item.id);
				const cut = place(dropped, item.id);
				return cut >= 0 ? path(curve(center(i), droppedCenter(cut)), "dropped", item.id) : "";
			});
	if (isFan && input.length === 1) paths.push(...dropped.map((item, i) => path(curve(center(0), droppedCenter(i)), "dropped", item.id)));
	const button = (item, side) =>
		`<button type="button" class="audit-thread-item"${focused === item.id ? ' data-focused="true"' : focused ? ' data-dimmed="true"' : ""}${side === "drop" ? ' data-dropped="true"' : ""} aria-pressed="${focused === item.id}" data-key="${side}-${esc(item.id)}" title="${esc(item.label)}" ${P.sets({ focused: focused === item.id ? null : item.id })}><span class="audit-thread-label">${esc(item.label).replace(/^[a-z]+\/(?=[\w.-]+$)/, '<span class="folder">$&</span>')}</span>${item.detail ? `<span class="audit-thread-detail">${esc(item.detail)}</span>` : ""}</button>`;
	const heading = (label, shown, size) => `<span class="audit-thread-head">${label}${shown < size ? `, first ${shown}` : ""}</span>`;
	const open = [...input, ...output, ...dropped].find((item) => item.id === focused);
	return `<div class="audit-threads-block"><div class="audit-threads" style="--thread-row:${THREAD.row}px"><div class="audit-thread-column">${heading(`Input · ${P.counted(sizes.input, stage.unitIn)}`, input.length, sizes.input)}${input.map((item) => button(item, "in")).join("")}</div><svg class="audit-thread-lines" width="100%" height="${height}" viewBox="0 0 ${THREAD.gutter} ${height}" preserveAspectRatio="none" aria-hidden="true">${paths.join("")}</svg><div class="audit-thread-column">${heading(`Output · ${P.counted(sizes.output, stage.unitOut)}`, output.length, sizes.output)}${output.map((item) => button(item, "out")).join("")}${dropped.length > 0 ? `${heading(`${stage.droppedLabel} · ${sizes.dropped}`, dropped.length, sizes.dropped)}${dropped.map((item) => button(item, "drop")).join("")}` : ""}</div></div>${open?.text ? `<div class="audit-thread-focus"><span class="mc-mono">${open.label}</span><p>${esc(open.text)}</p></div>` : ""}</div>`;
};

const items = (list) =>
	list.length === 0
		? '<p class="hint">Nothing here for this step.</p>'
		: `<ol class="audit-item-list">${list.map((item) => `<li class="audit-item"><span class="audit-item-rank mc-mono">${item.rank ?? ""}</span><div class="audit-item-body"><span class="audit-item-label mc-mono">${esc(item.label)}</span>${item.text ? `<p class="audit-item-text">${esc(item.text)}</p>` : ""}</div>${item.detail ? `<span class="audit-item-detail mc-mono">${esc(item.detail)}</span>` : ""}</li>`).join("")}</ol>`;

const rawOf = (stage) => {
	const passages = (list) => list.map(({ label, rank, detail }) => ({ concept_path: label, rank, detail }));
	return JSON.stringify(
		{
			step: stage.step,
			latency_ms: stage.milliseconds && Math.round(stage.milliseconds),
			model: stage.model,
			cost_usd: stage.cost && Number(stage.cost.toFixed(6)),
			input: passages(stage.input),
			output: passages(stage.output),
			dropped: passages(stage.dropped),
		},
		null,
		2,
	);
};

const inspector = (stage, run, { tab, focused }) => {
	const { sizes } = stage;
	const chip = (mark, text) => (text ? `<span class="audit-chip">${icon(mark, 12)}${text}</span>` : "");
	const hasDrops = stage.dropped.length > 0;
	const open = tab === "dropped" && !hasDrops ? "output" : tab;
	const tabs = [
		["output", "Output", sizes.output],
		["input", "Input", sizes.input],
		...(hasDrops ? [["dropped", stage.droppedLabel, sizes.dropped]] : []),
		["raw", "Raw", "JSON"],
	];
	const body = {
		output: () =>
			stage.prompt
				? `<pre class="prompt-text scroll-visible" tabindex="0">${esc(stage.prompt)}</pre>`
				: `${
						stage.answer
							? P.answerText(
									stage.answer,
									stage.output.map((item) => item.label),
								)
							: ""
					}${stage.answer && stage.output.length === 0 ? "" : items(stage.output)}`,
		input: () => items(stage.input),
		dropped: () => items(stage.dropped),
		raw: () => `<div class="audit-raw"><pre class="prompt-text scroll-visible" tabindex="0">${esc(rawOf(stage))}</pre></div>`,
	}[open]();
	return `<section class="audit-inspector" aria-label="${stage.label}"><div class="audit-inspector-head"><div><p class="audit-inspector-step"><span class="audit-dot" data-tone="${stage.tone}"></span><span class="mc-mono">${stage.step}</span></p><h2>${stage.label}</h2><p class="audit-inspector-does">${stage.does}</p></div><div class="audit-chips">${chip("cpu", stage.model)}${chip("hash", stage.tokens)}${chip("coins", stage.cost && P.formatCost(stage.cost))}</div></div>
	<section class="stat-tiles" aria-label="Totals of ${stage.label}">${P.statTile("log-in", "In", sizes.input, stage.unitIn[sizes.input === 1 ? 0 : 1])}${P.statTile("log-out", "Out", sizes.output, stage.unitOut[sizes.output === 1 ? 0 : 1])}${hasDrops ? P.statTile("filter", stage.droppedLabel, sizes.dropped, sizes.dropped === 1 ? "passage" : "passages") : ""}${stage.milliseconds === undefined ? "" : P.statTile("clock", "Time", P.formatStageTime(stage.milliseconds))}${stage.answer ? P.statTile("gauge", "Correct", `${run.score}%`) : ""}</section>
	${threads(stage, focused)}
	<div><div class="view-tabs view-tabs-line" role="tablist" aria-label="Data of ${stage.label}">${tabs.map(([id, label, count]) => `<button type="button" role="tab" class="view-tab" id="audit-tab-${id}" aria-controls="audit-data" aria-selected="${id === open}" tabindex="${id === open ? 0 : -1}" data-key="tab-${id}" ${P.sets({ tab: id })}>${label}<span class="view-tab-count">${count}</span></button>`).join("")}</div><div class="audit-tab" role="tabpanel" id="audit-data" aria-labelledby="audit-tab-${open}">${body}</div></div></section>`;
};

/** The step an audit opens on: where a wrong answer lost its source, else the answer. */
export const firstStageOf = (contender, id) => {
	const stages = R.auditOf(contender, id);
	const lost = P.questionOf(id).sources.at(-1);
	const at = R.RUNS[contender][id - 1].right ? -1 : stages.findIndex((stage) => stage.dropped.some((item) => item.id === lost));
	return at >= 0 ? at : stages.length - 1;
};

export const auditPage = (state) => {
	const { id, contender } = state.audit;
	const stages = R.auditOf(contender, id);
	const selected = clamp(state.stage, 0, stages.length - 1);
	const picker = P.select(
		"audit-contender",
		"auditContender",
		P.ALL.map((option) => ({ id: String(option), label: P.nameOf(option) })),
		String(contender),
	);
	return `<header class="page-head"><span class="page-head-icon" aria-hidden="true">${icon("list-tree")}</span><div class="page-head-text"><h2 class="display" tabindex="-1">Question audit</h2><p class="subhead">${P.questionOf(id).question}</p></div><div class="page-head-actions"><label class="sr-only" for="audit-contender">Contender</label>${picker}</div></header><div class="audit-workbench">${metro(stages, selected)}${inspector(stages[selected], R.RUNS[contender][id - 1], state)}</div>`;
};
