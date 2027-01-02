import { useLayoutEffect, useRef } from "react";

/** Starts a new view at the top of the page when it replaces another one without a route change. */
export function useViewStart(view: string) {
	const shownView = useRef(view);
	useLayoutEffect(() => {
		if (shownView.current === view) return;
		shownView.current = view;
		window.scrollTo({ top: 0, behavior: "instant" });
	}, [view]);
}
