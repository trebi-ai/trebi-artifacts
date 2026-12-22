import { describe, expect, it } from "vitest";
import { actions } from "../../src/runtime/actions";

const spec = { title: "Open a view", input: { type: "object" }, run: () => "done" };

describe("page actions", () => {
	it("refuses a bad name and a duplicate", () => {
		for (const name of ["", "Open", "1x", "a-b", "a".repeat(33)]) {
			expect(() => actions.define(name, spec), name).toThrow("bad page action name");
		}
		const stop = actions.define("open_view", spec);
		expect(() => actions.define("open_view", spec)).toThrow("already defined");
		stop();
	});

	it("lists the schemas, runs an action, and removes it", async () => {
		let undone = false;
		const stop = actions.define("open_view", {
			...spec,
			undo: () => {
				undone = true;
			},
		});
		expect(actions.list()).toEqual([
			{ name: "open_view", title: "Open a view", input: { type: "object" } },
		]);
		const r = await actions.run("open_view", {});
		expect(r.output).toBe("done");
		r.undo?.();
		expect(undone).toBe(true);
		stop();
		expect(actions.list()).toEqual([]);
		await expect(actions.run("open_view", {})).rejects.toThrow("no page action");
	});
});
