import { useEffect, useRef } from "react";
import { prefersReducedMotion } from "@/shared/lib/motion";
import { type ExplainerScene, ExplainerTimeline } from "./explainer-drawing";

// The timeline ends half a second after its last tween; the loop holds the finished frame longer.
const HOLD_MS = 1100;
const FADE_MS = 260;
// A tab in the background gives one long gap between frames; the loop goes on from where it was.
const LONGEST_FRAME_MS = 64;

/** Draws a short scene and loops it while it is mounted. Reduced motion shows the finished frame. */
export function LoopScene({
	scene,
	label,
}: {
	scene: ExplainerScene;
	label: string;
}) {
	const svgRef = useRef<SVGSVGElement>(null);
	useEffect(() => {
		const root = svgRef.current;
		if (!root) return;
		root.replaceChildren();
		const timeline = new ExplainerTimeline();
		scene(root, timeline);
		timeline.seal();
		const length = timeline.total + HOLD_MS;
		if (prefersReducedMotion()) {
			timeline.render(length);
			return;
		}
		let request = 0;
		let previous = performance.now();
		let time = 0;
		const paint = () => {
			timeline.render(time);
			root.style.opacity = String(
				Math.min(1, time / FADE_MS, (length - time) / FADE_MS),
			);
		};
		const advance = (now: number) => {
			time = (time + Math.min(LONGEST_FRAME_MS, now - previous)) % length;
			previous = now;
			paint();
			request = requestAnimationFrame(advance);
		};
		paint();
		request = requestAnimationFrame(advance);
		return () => cancelAnimationFrame(request);
	}, [scene]);
	return (
		<svg
			ref={svgRef}
			className="loop-scene"
			viewBox="0 0 320 150"
			role="img"
			aria-label={label}
		/>
	);
}
