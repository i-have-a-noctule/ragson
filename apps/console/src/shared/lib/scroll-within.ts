/** Shows an item of a scrolling pane with the smallest move, and never scrolls the page. */
export function scrollWithin(pane: HTMLElement, item: Element) {
	const paneBox = pane.getBoundingClientRect();
	const itemBox = item.getBoundingClientRect();
	if (itemBox.top < paneBox.top) pane.scrollTop -= paneBox.top - itemBox.top;
	else if (itemBox.bottom > paneBox.bottom)
		pane.scrollTop += itemBox.bottom - paneBox.bottom;
}
