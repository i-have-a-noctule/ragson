import { type RefObject, useEffect, useRef, useState } from "react";
import { groupAtTop } from "@/shared/lib/data-table";
import { formatInt } from "@/shared/lib/format";
import { scrollBehavior } from "@/shared/lib/motion";
import type { IconComponent } from "@/shared/ui/icons";

/** How a group of rows reads in its band and in the menu. */
export interface DataTableGroupInfo {
	label: string;
	/** One quiet question or fact beside the name. */
	description: string;
	icon: IconComponent;
}

export interface DataTableGroup extends DataTableGroupInfo {
	id: string;
	count: number;
}

const groupRowsOf = (scroller: HTMLElement) =>
	Array.from(
		scroller.querySelectorAll<HTMLTableRowElement>("tr.data-table-group"),
	);

/** The menu of a grouped table: it marks the group on screen and scrolls to another one. */
export function DataTableGroupMenu({
	label,
	groups,
	scrollerRef,
}: {
	label: string;
	groups: readonly DataTableGroup[];
	scrollerRef: RefObject<HTMLDivElement | null>;
}) {
	const [position, setPosition] = useState(0);
	// A short last group can not reach the top, so a chosen group stays marked until the table moves away from it.
	const [chosenId, setChosenId] = useState<string | null>(null);
	const arrival = useRef({ top: 0, distance: 0 });
	const currentId = chosenId ?? groups[position]?.id;

	useEffect(() => {
		const scroller = scrollerRef.current;
		if (!scroller) return;
		const follow = () => {
			setPosition(
				groupAtTop(
					groupRowsOf(scroller).map((row) => row.offsetTop),
					scroller.scrollTop + headHeightOf(scroller),
				),
			);
			const distance = Math.abs(scroller.scrollTop - arrival.current.top);
			if (distance > arrival.current.distance + 1) setChosenId(null);
			arrival.current.distance = distance;
		};
		scroller.addEventListener("scroll", follow, { passive: true });
		return () => scroller.removeEventListener("scroll", follow);
	}, [scrollerRef]);

	const goTo = (group: DataTableGroup, index: number) => {
		const scroller = scrollerRef.current;
		if (!scroller) return;
		const top = Math.min(
			groupRowsOf(scroller)[index].offsetTop - headHeightOf(scroller),
			scroller.scrollHeight - scroller.clientHeight,
		);
		arrival.current = { top, distance: Math.abs(scroller.scrollTop - top) };
		setChosenId(group.id);
		scroller.scrollTo({ top, behavior: scrollBehavior() });
	};

	return (
		<nav className="data-table-groups" aria-label={`Sections of ${label}`}>
			{groups.map((group, index) => (
				<button
					key={group.id}
					type="button"
					aria-current={group.id === currentId || undefined}
					onClick={() => goTo(group, index)}
				>
					<group.icon size={14} aria-hidden="true" />
					{group.label}
					<span className="data-table-group-count">
						{formatInt(group.count)}
					</span>
				</button>
			))}
		</nav>
	);
}

const headHeightOf = (scroller: HTMLElement) =>
	scroller.querySelector("thead")?.offsetHeight ?? 0;
