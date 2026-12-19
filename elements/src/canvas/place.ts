/** Places a node of the surface in world pixels. */
export function place(e: HTMLElement, x: number, y: number, w?: number, h?: number): void {
	e.style.left = `${x}px`;
	e.style.top = `${y}px`;
	if (w !== undefined) e.style.width = `${w}px`;
	if (h !== undefined) e.style.height = `${h}px`;
}
