import { describe, expect, it } from "vitest";
import type { CanvasDoc } from "../../src/canvas/camera";
import { diffBoards } from "../../src/canvas/diff";

const doc = (boards: CanvasDoc["boards"]): CanvasDoc => ({ v: 3, boards });
const empty = { added: [], removed: [], moved: [], resized: [], renamed: [] };

describe("diffBoards", () => {
	it("reports added, removed, moved, resized and renamed boards", () => {
		const prev = doc({
			"a.html": { x: 0, y: 0, w: 400, h: 300, title: "A" },
			"b.html": { x: 400, y: 0, w: 400, h: 300, title: "B" },
			"c.html": { x: 800, y: 0, w: 400, h: 300, title: "C" },
			"d.html": { x: 1200, y: 0, w: 400, h: 300, title: "D" },
		});
		const next = doc({
			"a.html": { x: 0, y: 0, w: 400, h: 300, title: "A" },
			"b.html": { x: 400, y: 40, w: 400, h: 300, title: "B" },
			"c.html": { x: 800, y: 0, w: 600, h: 300, title: "C" },
			"d.html": { x: 1200, y: 0, w: 400, h: 300, title: "Dee" },
			"e.html": { x: 1600, y: 0, w: 400, h: 300, title: "E" },
		});
		expect(diffBoards(prev, next)).toEqual({
			added: ["e.html"],
			removed: [],
			moved: ["b.html"],
			resized: ["c.html"],
			renamed: ["d.html"],
		});
	});

	it("reports a removed board", () => {
		const prev = doc({
			"a.html": { x: 0, y: 0, w: 400, h: 300 },
			"b.html": { x: 400, y: 0, w: 400, h: 300 },
		});
		const next = doc({ "a.html": { x: 0, y: 0, w: 400, h: 300 } });
		expect(diffBoards(prev, next)).toEqual({ ...empty, removed: ["b.html"] });
	});

	it("gives empty lists for the same doc", () => {
		const same = doc({
			"a.html": { x: 0, y: 0, w: 400, h: 300, title: "A" },
			"b.html": { x: 400, y: 0, w: 400, h: 300 },
		});
		expect(diffBoards(same, same)).toEqual(empty);
	});

	it("reads a doc with no boards", () => {
		expect(diffBoards({ v: 3, boards: {} }, { v: 3, boards: {} })).toEqual(empty);
		expect(diffBoards({ v: 3, boards: {} }, doc({ "a.html": { x: 0, y: 0, w: 1, h: 1 } }))).toEqual(
			{ ...empty, added: ["a.html"] },
		);
	});
});
