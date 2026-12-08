/**
 * The brand loaders in `public/brand/motion/` (see its README): two hats that move while work runs.
 * merge: experiment runs and app start. duel: comparing contenders. swap: re-score.
 * fill: long work such as an index build. trace: inline, in buttons and rows. pulse: small slots.
 */
export type LoaderMotion =
	| "merge"
	| "duel"
	| "swap"
	| "fill"
	| "trace"
	| "pulse";

/** inline: inside a row, a picker or a button. block: a panel or a section. page: a whole screen body. */
export type LoaderSize = "inline" | "block" | "page";

export const loaderSource = (motion: LoaderMotion) =>
	`/brand/motion/loader-${motion}.svg`;

interface LoaderProps {
	motion?: LoaderMotion;
	size?: LoaderSize;
	/** What is loading. Visible under a block or page loader; read by screen readers for every size. */
	label?: string;
}

export function Loader({
	motion = "pulse",
	size = "block",
	label = "Loading",
}: LoaderProps) {
	return (
		<span className="loader" data-size={size} role="status">
			<img
				className="loader-motion"
				src={loaderSource(motion)}
				alt=""
				aria-hidden="true"
			/>
			<span className={size === "inline" ? "sr-only" : "loader-label"}>
				{label}
			</span>
		</span>
	);
}
