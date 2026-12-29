import {
	type ComponentProps,
	type ReactElement,
	type ReactNode,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";
import { Button } from "@/shared/ui/button";
import {
	HoverCard,
	HoverCardContent,
	HoverCardTrigger,
} from "@/shared/ui/hover-card";
import { ArrowDownIcon, ArrowUpIcon, PlayIcon } from "@/shared/ui/icons";
import type { ConceptLoop } from "./concept-loop";
import type { ExplainerScene } from "./explainer-drawing";
import { LoopScene } from "./LoopScene";

// The next card opens before the last one is gone, so a move along a row of labels never blinks.
const OPEN_DELAY_MS = 90;
const CLOSE_DELAY_MS = 120;
const VIEWPORT_GAP_PX = 12;
const CONTROLS = "button, a, label, input, select, textarea";
const PLAY_BUTTON = "[data-loop-play]";

const controlOf = (target: EventTarget) =>
	target instanceof Element ? target.closest(CONTROLS) : null;

const showsFocusRing = (target: EventTarget) =>
	target instanceof Element && target.matches(":focus-visible");

function LoopStage({ loop }: { loop: ConceptLoop }) {
	const [scene, setScene] = useState<ExplainerScene | null>(null);
	const { loadScene } = loop;
	useEffect(() => {
		let isCurrent = true;
		void loadScene().then((loaded) => {
			if (isCurrent) setScene(() => loaded);
		});
		return () => {
			isCurrent = false;
		};
	}, [loadScene]);
	return (
		<div className="loop-stage">
			{scene && <LoopScene scene={scene} label={`How ${loop.name} works`} />}
		</div>
	);
}

interface LoopCardProps {
	loop: ConceptLoop;
	/** One quiet line under the loop: the default and the bounds, or where to read more. */
	note?: ReactNode;
	/** The element that plays the loop: it holds a control that takes the keyboard focus. */
	children: ReactElement;
}

/**
 * Plays a loop in a floating card while its child is under the pointer or holds the keyboard focus.
 * A tap toggles it. It is the tooltip of its child, so it can open inside a drawer.
 */
export function LoopCard({ loop, note, children }: LoopCardProps) {
	const [isOpen, setIsOpen] = useState(false);
	const triggerRef = useRef<HTMLAnchorElement>(null);
	const isTouchRef = useRef(false);
	const { better } = loop;

	useEffect(() => {
		if (!isOpen) return;
		const close = () => setIsOpen(false);
		window.addEventListener("scroll", close, { capture: true, passive: true });
		return () => window.removeEventListener("scroll", close, { capture: true });
	}, [isOpen]);

	const triggerProps: ComponentProps<typeof HoverCardTrigger> = {
		onPointerDown: (event) => {
			isTouchRef.current = event.pointerType === "touch";
		},
		onClick: (event) => {
			const control = controlOf(event.target);
			if (control && !control.matches(PLAY_BUTTON)) setIsOpen(false);
			else if (isTouchRef.current) setIsOpen(!isOpen);
			else if (control) setIsOpen(true);
		},
		// Radix opens on every focus; a click or a closed drawer also gives focus, and must not play.
		onFocus: (event) => {
			if (isTouchRef.current || !showsFocusRing(event.target))
				event.preventDefault();
		},
		onBlur: () => {
			isTouchRef.current = false;
		},
	};

	return (
		<HoverCard
			open={isOpen}
			onOpenChange={setIsOpen}
			openDelay={OPEN_DELAY_MS}
			closeDelay={CLOSE_DELAY_MS}
		>
			<HoverCardTrigger asChild ref={triggerRef} {...triggerProps}>
				{children}
			</HoverCardTrigger>
			<HoverCardContent
				role="tooltip"
				side="top"
				collisionPadding={VIEWPORT_GAP_PX}
				className="loop-card"
				onPointerDownOutside={(event) => {
					const { target } = event;
					if (target instanceof Node && triggerRef.current?.contains(target))
						event.preventDefault();
				}}
			>
				<div className="loop-card-head">
					<strong>{loop.name}</strong>
					{better && (
						<span>
							{better === "higher" ? (
								<ArrowUpIcon size={12} aria-hidden="true" />
							) : (
								<ArrowDownIcon size={12} aria-hidden="true" />
							)}
							{better === "higher" ? "Higher is better" : "Lower is better"}
						</span>
					)}
				</div>
				<p className="loop-card-question">{loop.question}</p>
				<LoopStage loop={loop} />
				{note && <p className="loop-card-note">{note}</p>}
			</HoverCardContent>
		</HoverCard>
	);
}

interface LoopLabelProps {
	/** Without a loop the label shows alone, so a caller needs no branch. */
	loop: ConceptLoop | undefined;
	note?: ReactNode;
	/** The label of the concept. */
	children: ReactNode;
	/** The id of the label text, for a group that takes its name from it. */
	id?: string;
}

/** A label that plays: point at it, or use its small play button with the keyboard or a tap. */
export function LoopLabel({ loop, note, children, id }: LoopLabelProps) {
	const labelId = useId();
	if (!loop) return <>{children}</>;
	return (
		<LoopCard loop={loop} note={note}>
			<span className="loop-label">
				<span id={id ?? labelId} className="loop-label-text">
					{children}
				</span>
				<Button
					type="button"
					variant="icon"
					className="loop-play"
					aria-label={`Play how ${loop.name} works`}
					data-loop-play
				>
					<PlayIcon aria-hidden="true" />
				</Button>
			</span>
		</LoopCard>
	);
}
