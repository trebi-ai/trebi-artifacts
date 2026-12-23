import { afterEach, describe, expect, it, vi } from "vitest";
import { actions } from "../../src/runtime/actions";
import { connectHost } from "../../src/runtime/host";
import { cleanup, mount, until } from "../helpers/page";

type Sent = Record<string, unknown>;

/** An app page in a frame. The test plays the parent. */
function framed(hash = "#/car/c1") {
	const sent: Sent[] = [];
	const parent = { postMessage: (m: Sent) => sent.push(m) };
	const location = { hash, reload: vi.fn() };
	const win = Object.assign(new EventTarget(), { parent, location, document });
	const state = connectHost(win as unknown as Window);
	const say = (data: Sent, source: unknown = parent) =>
		win.dispatchEvent(
			Object.assign(new Event("message"), { data: { trebi: "host", ...data }, source }),
		);
	const got = (type: string) => sent.filter((m) => m.type === type);
	return { state, location, say, got };
}

const undefine: (() => void)[] = [];
const define = (...args: Parameters<typeof actions.define>) =>
	undefine.push(actions.define(...args));
afterEach(() => {
	for (const fn of undefine.splice(0)) fn();
	cleanup();
});

describe("app host", () => {
	it("tells the actions, runs one, and undoes it", async () => {
		let filter = "";
		const { say, got } = framed();
		expect(got("ready")).toHaveLength(1);
		say({ type: "hello", agent: true });
		await until(() => got("actions").length === 1);
		define("show", {
			title: "Show",
			run: (input) => {
				filter = (input as { who: string }).who;
				return { shown: filter };
			},
			undo: () => {
				filter = "";
			},
		});
		await until(() => got("actions").length === 2);
		expect(got("actions")[1]).toMatchObject({ view: "car/c1", actions: [{ name: "show" }] });
		say({ type: "run", call_id: "1", name: "show", input: { who: "Emma" } });
		await until(() => got("result").length === 1);
		expect(got("result")[0]).toMatchObject({
			trebi: "page",
			call_id: "1",
			ok: true,
			output: { shown: "Emma" },
			undo: true,
		});
		say({ type: "undo", call_id: "1" });
		expect(filter).toBe("");
		say({ type: "run", call_id: "2", name: "none" });
		await until(() => got("result").length === 2);
		expect(got("result")[1]).toMatchObject({ ok: false, error: "no page action none" });
	});

	it("ignores a message that is not from the parent", () => {
		const { state, say } = framed();
		say({ type: "hello", agent: true }, window);
		expect(state.agent).toBe(false);
		say({ type: "hello", agent: true });
		expect(state.agent).toBe(true);
	});

	it("reloads on a reload message and keeps the route", () => {
		const { location, say } = framed();
		say({ type: "reload" });
		expect(location.reload).toHaveBeenCalledOnce();
		expect(location.hash).toBe("#/car/c1");
	});

	it("waits while a form is open", async () => {
		const sheet = mount("<t-sheet open><form></form></t-sheet>").querySelector("t-sheet");
		const { location, say } = framed();
		say({ type: "reload" });
		expect(location.reload).not.toHaveBeenCalled();
		sheet?.removeAttribute("open");
		await vi.waitFor(() => expect(location.reload).toHaveBeenCalledOnce(), { timeout: 2000 });
	});
});
