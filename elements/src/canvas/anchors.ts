// The anchors of comment mode on a canvas: the canvas position under a point of the screen,
// the board that is the nearest to a position, and the board that a region is on. It has no
// DOM, so the unit tests run it in node.
import {
	type BoardSpec,
	boardPaths,
	type Camera,
	type CanvasDoc,
	type Point,
	type Rect,
} from "./camera";

/** The canvas point that is at the screen point p: the inverse of toScreen. */
export const toCanvas = (c: Camera, p: Point): Point => ({
	x: (p.x - c.x) / c.zoom,
	y: (p.y - c.y) / c.zoom,
});

/** The board with the shortest distance from p to its rectangle. Null when the canvas has no board. */
export function nearestBoard(doc: CanvasDoc, p: Point): string | null {
	let best: string | null = null;
	let bestDistance = Number.POSITIVE_INFINITY;
	for (const path of boardPaths(doc)) {
		const b = doc.boards[path] as BoardSpec;
		const distance = Math.hypot(
			Math.max(b.x - p.x, p.x - b.x - b.w, 0),
			Math.max(b.y - p.y, p.y - b.y - b.h, 0),
		);
		if (distance < bestDistance) {
			best = path;
			bestDistance = distance;
		}
	}
	return best;
}

/** The board with the largest overlap with r, and r in the pixels of that board, clamped to it. Null when no board overlaps. */
export function regionBoard(doc: CanvasDoc, r: Rect): { board: string; box: Rect } | null {
	let best: { board: string; box: Rect } | null = null;
	let area = 0;
	for (const path of boardPaths(doc)) {
		const b = doc.boards[path] as BoardSpec;
		const x = Math.max(r.x, b.x);
		const y = Math.max(r.y, b.y);
		const right = Math.min(r.x + r.w, b.x + b.w);
		const bottom = Math.min(r.y + r.h, b.y + b.h);
		if (right <= x || bottom <= y || (right - x) * (bottom - y) <= area) continue;
		area = (right - x) * (bottom - y);
		best = { board: path, box: { x: x - b.x, y: y - b.y, w: right - x, h: bottom - y } };
	}
	return best;
}
