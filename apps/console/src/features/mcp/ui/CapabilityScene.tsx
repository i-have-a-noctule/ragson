import type { ReactNode } from "react";
import type { CapabilityId } from "../model/example-prompts";

/** Small before and after drawings on a 96 x 64 grid: grey is before, violet is what the agent made. */
const Picture = ({ children }: { children: ReactNode }) => (
	<svg viewBox="0 0 96 64" className="capability-picture" aria-hidden="true">
		{children}
	</svg>
);

const Page = ({
	x,
	y,
	tone = "off",
}: {
	x: number;
	y: number;
	tone?: string;
}) => (
	<g data-tone={tone} transform={`translate(${x} ${y})`}>
		<path
			className="capability-shape"
			d="M2 0h13l7 7v19a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2V2a2 2 0 0 1 2-2Z"
		/>
		<path className="capability-stroke" d="M5 12h12M5 17h12M5 22h7" />
	</g>
);

const Bars = ({
	heights,
	best,
}: {
	heights: readonly number[];
	best?: number;
}) => (
	<>
		{heights.map((height, at) => (
			<rect
				key={height}
				className="capability-fill"
				data-tone={at === best ? "on" : "off"}
				x={16 + at * 17}
				y={54 - height}
				width={12}
				height={height}
				rx={2}
			/>
		))}
	</>
);

const Line = ({
	y,
	width,
	tone = "off",
	x = 14,
}: {
	y: number;
	width: number;
	tone?: string;
	x?: number;
}) => (
	<rect
		className="capability-fill"
		data-tone={tone}
		x={x}
		y={y}
		width={width}
		height={5}
		rx={2.5}
	/>
);

const Check = ({ x, y }: { x: number; y: number }) => (
	<path className="capability-stroke" data-tone="on" d={`M${x} ${y}l3 3 6-7`} />
);

const DOTS = [
	[20, 18],
	[48, 12],
	[76, 22],
	[30, 46],
	[62, 50],
] as const;
const Dots = ({ tone }: { tone: string }) => (
	<>
		{DOTS.map(([x, y]) => (
			<circle
				key={`${x}-${y}`}
				className="capability-shape"
				data-tone={tone}
				cx={x}
				cy={y}
				r={6}
			/>
		))}
	</>
);

const SCENES: Record<CapabilityId, { before: ReactNode; after: ReactNode }> = {
	experiments: {
		before: (
			<>
				<rect
					className="capability-shape"
					x="16"
					y="18"
					width="28"
					height="28"
					rx="6"
				/>
				<rect
					className="capability-shape"
					x="52"
					y="18"
					width="28"
					height="28"
					rx="6"
				/>
				<text x="30" y="37">
					?
				</text>
				<text x="66" y="37">
					?
				</text>
			</>
		),
		after: <Bars heights={[18, 26, 34, 42]} best={3} />,
	},
	results: {
		before: (
			<>
				{[14, 26, 38, 50].map((y) => (
					<g key={y}>
						<Line x={14} y={y - 3} width={18} />
						<Line x={38} y={y - 3} width={18} />
						<Line x={62} y={y - 3} width={18} />
					</g>
				))}
			</>
		),
		after: (
			<g data-tone="on">
				<path className="capability-shape" d="M34 10h28v12a14 14 0 0 1-28 0Z" />
				<path
					className="capability-stroke"
					d="M34 14h-8c0 8 3 12 9 12M62 14h8c0 8-3 12-9 12M48 36v10M36 54h24M40 54c0-5 3-8 8-8s8 3 8 8"
				/>
			</g>
		),
	},
	"knowledge-bases": {
		before: (
			<>
				<Page x={12} y={8} />
				<Page x={37} y={24} />
				<Page x={62} y={10} />
			</>
		),
		after: (
			<g data-tone="on">
				<path
					className="capability-shape"
					d="M20 14h20l5 6h31a3 3 0 0 1 3 3v28a3 3 0 0 1-3 3H20a3 3 0 0 1-3-3V17a3 3 0 0 1 3-3Z"
				/>
				<path className="capability-stroke" d="M28 32h40M28 40h28" />
			</g>
		),
	},
	indexes: {
		before: (
			<>
				<rect
					className="capability-shape"
					x="28"
					y="6"
					width="40"
					height="52"
					rx="3"
				/>
				{[14, 21, 28, 35, 42, 49].map((y) => (
					<Line key={y} x={34} y={y - 2} width={28} />
				))}
			</>
		),
		after: (
			<>
				{[8, 27, 46].map((y, row) =>
					[14, 39, 64].map((x, column) => (
						<rect
							key={`${x}-${y}`}
							className="capability-shape"
							data-tone={row === 1 && column === 1 ? "on" : "off"}
							x={x}
							y={y - 2}
							width="20"
							height="14"
							rx="3"
						/>
					)),
				)}
				<circle
					className="capability-stroke"
					data-tone="on"
					cx="49"
					cy="32"
					r="15"
				/>
				<path className="capability-stroke" data-tone="on" d="M60 43l10 11" />
			</>
		),
	},
	testsets: {
		before: <Page x={37} y={18} />,
		after: (
			<>
				{[10, 26, 42].map((y, at) => (
					<g key={y}>
						<Line x={32} y={y + 1} width={[46, 36, 42][at] ?? 40} />
						<Check x={15} y={y + 3} />
					</g>
				))}
			</>
		),
	},
	tune: {
		before: (
			<>
				<path className="capability-stroke" d="M14 32h68" />
				<circle className="capability-shape" cx="36" cy="32" r="8" />
			</>
		),
		after: (
			<>
				<path
					className="capability-stroke"
					d="M14 52c14-4 20-34 36-34s18 20 32 24"
				/>
				<circle
					className="capability-shape"
					data-tone="on"
					cx="50"
					cy="18"
					r="7"
				/>
			</>
		),
	},
	questions: {
		before: (
			<>
				<path
					className="capability-shape"
					d="M22 12h52a4 4 0 0 1 4 4v24a4 4 0 0 1-4 4H42l-10 9v-9H22a4 4 0 0 1-4-4V16a4 4 0 0 1 4-4Z"
				/>
				<text x="48" y="34">
					?
				</text>
			</>
		),
		after: (
			<>
				<path
					className="capability-shape"
					data-tone="on"
					d="M22 12h52a4 4 0 0 1 4 4v24a4 4 0 0 1-4 4H64v9l-10-9H22a4 4 0 0 1-4-4V16a4 4 0 0 1 4-4Z"
				/>
				<Line x={27} y={20} width={42} tone="on" />
				<Line x={27} y={30} width={26} tone="on" />
			</>
		),
	},
	evaluators: {
		before: [12, 29, 46].map((y) => <Line key={y} x={14} y={y} width={52} />),
		after: (
			<>
				{[12, 29, 46].map((y) => (
					<Line key={y} x={14} y={y} width={46} />
				))}
				<Check x={70} y={15} />
				<path className="capability-stroke" d="M71 32h8" />
				<Check x={70} y={49} />
			</>
		),
	},
	"entity-graphs": {
		before: <Dots tone="off" />,
		after: (
			<>
				<path
					className="capability-stroke"
					data-tone="on"
					d="M20 18l28-6 28 10-14 28-32-4ZM48 12 30 46M20 18l42 32"
				/>
				<Dots tone="on" />
			</>
		),
	},
	rescore: {
		before: <Bars heights={[30, 24, 36, 28]} />,
		after: <Bars heights={[24, 32, 42, 22]} best={2} />,
	},
	setup: {
		before: [12, 29, 46].map((y) => (
			<g key={y}>
				<circle className="capability-stroke" cx="19" cy={y + 2} r="4.5" />
				<Line x={34} y={y} width={44} />
			</g>
		)),
		after: [12, 29, 46].map((y) => (
			<g key={y}>
				<Check x={14} y={y + 2} />
				<Line x={34} y={y} width={44} />
			</g>
		)),
	},
	"clean-up": {
		before: [8, 20, 32, 44].map((y, at) => (
			<Line key={y} x={14} y={y} width={[66, 40, 58, 30][at] ?? 40} />
		)),
		after: (
			<>
				<Line x={14} y={20} width={66} tone="on" />
				<Line x={14} y={36} width={58} tone="on" />
			</>
		),
	},
};

/** One side of a capability: what the user has before, and what the agent leaves after. */
export function CapabilityScene({
	id,
	side,
}: {
	id: CapabilityId;
	side: "before" | "after";
}) {
	return <Picture>{SCENES[id][side]}</Picture>;
}
