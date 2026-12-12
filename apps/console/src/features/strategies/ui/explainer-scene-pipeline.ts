import {
	activate,
	answerPanel,
	COLOR,
	curve,
	type ExplainerScene,
	type ExplainerTimeline,
	group,
	packet,
	questionCard,
	type StageKind,
	type StageSpec,
	stageNode,
	strokePath,
} from "@/shared/ui/explainer/explainer-drawing";
import {
	type ExplainerColumn,
	type ExplainerStage,
	explainerColumnsOf,
} from "../model/explainer-pipeline";
import { SAMPLE_ANSWERS, SAMPLE_QUESTION } from "../model/explainer-sample";
import type { StrategyParameterCatalog } from "../model/strategy-types";

const QUESTION_X = 88;
const CENTER_Y = 182;
const FIRST_COLUMN_X = 270;
const COLUMNS_WIDTH = 590;
const STAGE_WIDTH = 150;
const STAGE_HEIGHT = 62;
const STAGE_GAP = 104;
const COLUMN_DURATION = 2700;
const FIRST_COLUMN_AT = 1500;
const PACKET_DELAYS = [0, 280];
const EDGE_DRAW_DURATION = 650;
const PACKET_START_OFFSET = 250;
const STAGE_ACTIVATION_DELAY = 1200;
const ANSWER_LEAD_TIME = 1000;

interface Point {
	x: number;
	y: number;
}

const drawnKindOf = (stage: ExplainerStage): StageKind =>
	stage.isAnswer ? "answer" : stage.kind;

const columnXOf = (columnIndex: number, columnCount: number) =>
	FIRST_COLUMN_X +
	(columnCount > 1 ? columnIndex * (COLUMNS_WIDTH / (columnCount - 1)) : 0);

function stageSpecsOf(column: ExplainerColumn, x: number): StageSpec[] {
	return column.stages.map((stage, index) => ({
		kind: drawnKindOf(stage),
		title: stage.title,
		detail: stage.callsModel ? "model call" : "",
		callsModel: stage.callsModel,
		x,
		y: CENTER_Y + (index - (column.stages.length - 1) / 2) * STAGE_GAP,
		width: STAGE_WIDTH,
		height: STAGE_HEIGHT,
	}));
}

function connect(
	timeline: ExplainerTimeline,
	layers: { edges: SVGGElement; packets: SVGGElement },
	from: readonly Point[],
	to: readonly StageSpec[],
	at: number,
	color: string,
) {
	for (const start of from) {
		for (const end of to) {
			const edge = strokePath(
				layers.edges,
				curve(
					start.x + STAGE_WIDTH / 2,
					start.y,
					end.x - STAGE_WIDTH / 2,
					end.y,
				),
				"diagram-edge",
			);
			timeline.to(edge, { draw: [0, 1] }, at, EDGE_DRAW_DURATION);
			for (const delay of PACKET_DELAYS) {
				packet(
					timeline,
					layers.packets,
					edge,
					at + PACKET_START_OFFSET + delay,
					color,
				);
			}
		}
	}
}

/** Draws any architecture from its catalog stages, for a strategy without its own scene. */
export const pipelineScene =
	(catalog: StrategyParameterCatalog): ExplainerScene =>
	(root, timeline) => {
		const edges = group(root);
		const nodes = group(root);
		const packets = group(root);
		const question = questionCard(nodes, QUESTION_X, CENTER_Y, SAMPLE_QUESTION);
		timeline.to(
			question,
			{ opacity: [0, 1], scale: [0.92, 1] },
			100,
			600,
			"out",
		);
		timeline.step(0, "The question arrives", catalog.description);

		const columns = explainerColumnsOf(catalog);
		let previous: Point[] = [{ x: QUESTION_X, y: CENTER_Y }];
		let time = FIRST_COLUMN_AT;
		columns.forEach((column, columnIndex) => {
			const current = stageSpecsOf(
				column,
				columnXOf(columnIndex, columns.length),
			);
			timeline.step(time, column.title, column.body);
			const color = columnIndex === 0 ? COLOR.question : COLOR.passage;
			connect(timeline, { edges, packets }, previous, current, time, color);
			for (const spec of current) {
				const tint = spec.kind === "answer" ? COLOR.answerTint : undefined;
				activate(
					timeline,
					stageNode(nodes, spec),
					time + STAGE_ACTIVATION_DELAY,
					tint,
				);
			}
			previous = current;
			time += COLUMN_DURATION;
		});

		answerPanel(
			timeline,
			root,
			time - ANSWER_LEAD_TIME,
			SAMPLE_ANSWERS.withCalendar,
		);
	};
