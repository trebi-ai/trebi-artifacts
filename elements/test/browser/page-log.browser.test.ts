import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Bridge } from "../../src/runtime/bridge";
import { log, PageLog } from "../../src/runtime/log";
import { type PageLogLine, PROTOCOL } from "../../src/runtime/protocol";

// The test window is the page of the app "cars". fetch is the fake route of the app.

const realFetch = window.fetch;
const realPath = location.pathname + location.search;
let batches: PageLogLine[][];
let bridge: Bridge;
let stop: () => void;

const answer = (status: number, body: unknown, trace?: string) =>
	new Response(JSON.stringify(body), {
		status,
		headers: trace ? { "X-Trebi-Trace": trace } : {},
	});

async function route(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
	const url = String(input);
	if (!url.endsWith("_trebi/bridge")) return answer(500, {}, "tr_fetch");
	const body = JSON.parse(String(init?.body));
	if (body.hello) {
		return answer(200, {
			v: PROTOCOL,
			type: "ready",
			artifact: { id: "art_1", version: 1, title: "Cars", type: "app" },
			capabilities: ["db", "log"],
			viewer: { kind: "owner", id: "owner" },
		});
	}
	const { id, capability, args } = body.request;
	if (capability !== "log") {
		return answer(412, { error: { code: "conflict", message: "stale" } }, "tr_bridge");
	}
	batches.push(args.lines);
	return answer(200, {
		v: PROTOCOL,
		type: "response",
		id,
		result: { accepted: args.lines.length },
	});
}

beforeEach(() => {
	batches = [];
	history.replaceState(null, "", "/apps/cars/");
	window.fetch = route;
	vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
	bridge = new Bridge(window);
	stop = new PageLog(bridge, "/apps/cars/").start();
});

afterEach(() => {
	stop();
	bridge.close();
	vi.useRealTimers();
	window.fetch = realFetch;
	history.replaceState(null, "", realPath);
});

/** Ends the wait of the queue and gives the lines that went out. */
async function sent(): Promise<PageLogLine[]> {
	await vi.advanceTimersByTimeAsync(2000);
	// The answer of a Response takes real tasks to read.
	await vi.waitFor(() => expect(batches).not.toHaveLength(0));
	return batches.flat();
}

describe("the log of an app page", () => {
	it("sends one page.error line with the stack for a thrown error", async () => {
		const error = new TypeError("boom");
		// A real uncaught error would fail the test run.
		window.dispatchEvent(new ErrorEvent("error", { error, message: "boom" }));
		expect(await sent()).toMatchObject([
			{ level: "error", event: "page.error", err: "boom", stack: error.stack, url: "/apps/cars/" },
		]);
	});

	it("sends a line with the trace for a failed bridge call and a 500 fetch", async () => {
		const get = { capability: "db", method: "get", args: { collection: "car", key: "k" } } as const;
		await expect(bridge.request(get)).rejects.toMatchObject({ code: "conflict" });
		await fetch("/apps/cars/api/car/01JABCDEFG123?owner=ana", { method: "post" });
		expect(await sent()).toMatchObject([
			{
				event: "bridge.fail",
				trace: "tr_bridge",
				fields: { capability: "db", method: "get", code: "conflict" },
			},
			{
				event: "fetch.fail",
				trace: "tr_fetch",
				fields: { method: "POST", path: "/apps/cars/api/car/:id", status: 500 },
			},
		]);
	});

	it("sends 25 lines in two calls", async () => {
		for (let i = 0; i < 25; i++) log.info("row.saved", { i });
		await sent();
		expect(batches.map((b) => b.length)).toEqual([20, 5]);
	});

	it("drops the lines over the limit and sends their count", async () => {
		for (let i = 0; i < 70; i++) log.info("row.saved");
		expect(await sent()).toHaveLength(60);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(batches.flat().slice(60)).toMatchObject([
			{ level: "warn", event: "log.dropped", fields: { count: 10 } },
		]);
	});

	it("hides a secret field and keeps a line under 2 KiB", async () => {
		log.warn("login.failed", { msg: "no", user: { password: "hunter2" } });
		log.error("save.failed", { error: new Error("é".repeat(3000)) });
		const [login, save] = await sent();
		expect(login).toMatchObject({ msg: "no", fields: { user: { password: "‹hidden›" } } });
		expect(save?.err).toMatch(/^é+$/);
		expect(new TextEncoder().encode(JSON.stringify(save)).length).toBeLessThanOrEqual(2048);
	});

	it("sends at once with keepalive when the page hides", async () => {
		const calls = vi.fn(route);
		// The wrapper of the log calls the fetch that it found at its start.
		stop();
		window.fetch = calls;
		stop = new PageLog(bridge, "/apps/cars/").start();
		await bridge.connect();
		log.info("page.left");
		vi.spyOn(document, "hidden", "get").mockReturnValue(true);
		document.dispatchEvent(new Event("visibilitychange"));
		await vi.advanceTimersByTimeAsync(0);
		expect(calls.mock.lastCall?.[1]).toMatchObject({ keepalive: true });
		vi.restoreAllMocks();
	});
});
