// The diff of two canvas docs. It has no DOM, so the unit tests run it in node.
import type { BoardSpec, CanvasDoc } from "./camera";

export interface BoardDiff {
	added: string[];
	removed: string[];
	moved: string[];
	resized: string[];
	renamed: string[];
}

const title = (b: BoardSpec): string => b.title ?? "";

/** Tells which boards were added, removed, moved, resized or renamed between prev and next. */
export function diffBoards(prev: CanvasDoc, next: CanvasDoc): BoardDiff {
	const out: BoardDiff = { added: [], removed: [], moved: [], resized: [], renamed: [] };
	const before = prev.boards ?? {};
	const after = next.boards ?? {};
	for (const path of Object.keys(after)) {
		const b = after[path];
		const a = before[path];
		if (!b) continue;
		if (!a) {
			out.added.push(path);
			continue;
		}
		if (a.x !== b.x || a.y !== b.y) out.moved.push(path);
		if (a.w !== b.w || a.h !== b.h) out.resized.push(path);
		if (title(a) !== title(b)) out.renamed.push(path);
	}
	for (const path of Object.keys(before)) if (!after[path]) out.removed.push(path);
	return out;
}
