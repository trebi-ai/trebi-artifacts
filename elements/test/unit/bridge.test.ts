import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Bridge, BridgeError, type BridgeWindow } from "../../src/runtime/bridge";
import { BridgeChat } from "../../src/runtime/capabilities";
import { PROTOCOL, type ReadyFrame } from "../../src/runtime/protocol";
import { install, TrebiRuntime } from "../../src/runtime/trebi";

class FakeHost {
	frames: Record<string, unknown>[] = [];
	postMessage(message: unknown) {
		this.frames.push(message as Record<string, unknown>);
	}
	ofType(type: string) {
		return this.frames.filter((f) => f.type === type);
	}
}

class FakeWindow implements BridgeWindow {
	parent: FakeHost = new FakeHost();
	readonly other = new FakeHost();
	#listeners = new Set<(e: MessageEvent) => void>();
	addEventListener(_type: "message", fn: (e: MessageEvent) => void) {
		this.#listeners.add(fn);
	}
	removeEventListener(_type: "message", fn: (e: MessageEvent) => void) {
		this.#listeners.delete(fn);
	}
	get listeners() {
		return this.#listeners.size;
	}
	/** Delivers a message as if `source` posted it. */
	deliver(data: unknown, source: unknown = this.parent) {
		for (const fn of this.#listeners) fn({ data, source } as MessageEvent);
	}
}

const ready = (capabilities: ReadyFrame["capabilities"]): ReadyFrame => ({
	v: PROTOCOL,
	type: "ready",
	artifact: { id: "art_1", version: 1, title: "T", type: "app" },
	capabilities,
	viewer: { kind: "owner", id: "owner" },
});

const response = (id: string, result: unknown) => ({ v: PROTOCOL, type: "response", id, result });

beforeEach(() => {
	vi.useFakeTimers();
});
afterEach(() => {
	vi.useRealTimers();
});

describe("Bridge", () => {
	it("sends hello again until the host answers ready", async () => {
		const win = new FakeWindow();
		const bridge = new Bridge(win, { helloEveryMs: 100 });
		const p = bridge.connect();
		await vi.advanceTimersByTimeAsync(250);
		expect(win.parent.ofType("hello").length).toBe(3);
		win.deliver(ready(["db"]));
		await expect(p).resolves.toMatchObject({ type: "ready" });
		await vi.advanceTimersByTimeAsync(500);
		expect(win.parent.ofType("hello").length).toBe(3);
	});

	it("fails with no_host when no ready comes", async () => {
		const win = new FakeWindow();
		const bridge = new Bridge(win);
		const p = bridge.connect(1000);
		const caught = p.catch((e: unknown) => e);
		await vi.advanceTimersByTimeAsync(1000);
		const err = await caught;
		expect(err).toBeInstanceOf(BridgeError);
		expect((err as BridgeError).code).toBe("no_host");
	});

	it("fails with no_host at once when the page is the top window", async () => {
		const win = new FakeWindow();
		win.parent = win as unknown as FakeHost;
		await expect(new Bridge(win).connect()).rejects.toMatchObject({ code: "no_host" });
	});

	it("ignores a reply whose source is not window.parent", async () => {
		const win = new FakeWindow();
		const bridge = new Bridge(win);
		const p = bridge.connect(1000);
		const caught = p.catch((e: unknown) => e);
		win.deliver(ready(["db"]), win.other);
		await vi.advanceTimersByTimeAsync(1000);
		expect(((await caught) as BridgeError).code).toBe("no_host");
		expect(bridge.ready).toBeNull();
	});

	it("ignores a frame of another protocol version", async () => {
		const win = new FakeWindow();
		const bridge = new Bridge(win);
		const p = bridge.connect(500);
		const caught = p.catch((e: unknown) => e);
		win.deliver({ ...ready(["db"]), v: "trebi-artifact/2" });
		await vi.advanceTimersByTimeAsync(500);
		expect(((await caught) as BridgeError).code).toBe("no_host");
	});

	it("answers a request with the result of the matching response", async () => {
		const win = new FakeWindow();
		const bridge = new Bridge(win);
		win.deliver(ready(["db"]));
		const p = bridge.request({
			capability: "db",
			method: "get",
			args: { collection: "n", key: "k" },
		});
		await vi.advanceTimersByTimeAsync(0);
		const [req] = win.parent.ofType("request");
		expect(req).toMatchObject({
			capability: "db",
			method: "get",
			args: { collection: "n", key: "k" },
		});
		win.deliver(response("other", { record: 1 }));
		win.deliver(response(req?.id as string, { record: null }));
		await expect(p).resolves.toEqual({ record: null });
	});

	it("rejects with the code of an error frame", async () => {
		const win = new FakeWindow();
		const bridge = new Bridge(win);
		win.deliver(ready(["ask"]));
		const p = bridge.request({ capability: "ask", method: "ask", args: { prompt: "x" } });
		const caught = p.catch((e: unknown) => e);
		await vi.advanceTimersByTimeAsync(0);
		const [req] = win.parent.ofType("request");
		win.deliver({
			v: PROTOCOL,
			type: "error",
			id: req?.id,
			error: { code: "rate_limited", message: "slow down", details: { retry_after_ms: 5 } },
		});
		const err = (await caught) as BridgeError;
		expect(err).toBeInstanceOf(BridgeError);
		expect(err.code).toBe("rate_limited");
		expect(err.message).toBe("slow down");
		expect(err.details).toEqual({ retry_after_ms: 5 });
	});

	it("sends cancel and fails with timeout when a request takes too long", async () => {
		const win = new FakeWindow();
		const bridge = new Bridge(win);
		win.deliver(ready(["ask"]));
		const p = bridge.request(
			{ capability: "ask", method: "ask", args: { prompt: "x" } },
			{ timeoutMs: 100 },
		);
		const caught = p.catch((e: unknown) => e);
		await vi.advanceTimersByTimeAsync(100);
		expect(((await caught) as BridgeError).code).toBe("timeout");
		const [req] = win.parent.ofType("request");
		expect(win.parent.ofType("cancel")).toEqual([{ v: PROTOCOL, type: "cancel", id: req?.id }]);
	});

	it("sends cancel when the signal aborts", async () => {
		const win = new FakeWindow();
		const bridge = new Bridge(win);
		win.deliver(ready(["ask"]));
		const ctl = new AbortController();
		const p = bridge.request(
			{ capability: "ask", method: "ask", args: { prompt: "x" } },
			{ signal: ctl.signal },
		);
		const caught = p.catch((e: unknown) => e);
		await vi.advanceTimersByTimeAsync(0);
		ctl.abort();
		expect(((await caught) as DOMException).name).toBe("AbortError");
		expect(win.parent.ofType("cancel").length).toBe(1);
	});

	it("passes each event to its listeners and keeps the newest one", async () => {
		const win = new FakeWindow();
		const bridge = new Bridge(win);
		const seen: unknown[] = [];
		const off = bridge.on("theme", (t) => seen.push(t));
		const frame = (mode: string) => ({
			v: PROTOCOL,
			type: "event",
			name: "theme",
			data: { mode },
		});
		win.deliver(frame("dark"));
		win.deliver({ v: PROTOCOL, type: "event", name: "unknown.event", data: 1 });
		off();
		win.deliver(frame("light"));
		expect(seen).toEqual([{ mode: "dark" }]);
		expect(bridge.last("theme")).toEqual({ mode: "light" });
	});

	it("posts a page event to the host", () => {
		const win = new FakeWindow();
		new Bridge(win).emit("page.error", { message: "boom" });
		expect(win.parent.ofType("event")).toEqual([
			{ v: PROTOCOL, type: "event", name: "page.error", data: { message: "boom" } },
		]);
	});

	it("stops listening on close and fails the open requests", async () => {
		const win = new FakeWindow();
		const bridge = new Bridge(win);
		win.deliver(ready(["db"]));
		const p = bridge.request({ capability: "db", method: "list", args: { collection: "n" } });
		const caught = p.catch((e: unknown) => e);
		await vi.advanceTimersByTimeAsync(0);
		bridge.close();
		expect(((await caught) as BridgeError).code).toBe("no_host");
		expect(win.listeners).toBe(0);
	});
});

describe("Bridge on an app page", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	const reply = (status: number, body: unknown) =>
		new Response(JSON.stringify(body), {
			status,
			headers: { "content-type": "application/json" },
		});

	/** Puts the page at pathname. Each call of its bridge route gets the answer of answer(body). */
	function appPage(pathname: string, answer: (body: Record<string, unknown>) => Response) {
		vi.stubGlobal("location", { pathname });
		const fetchMock = vi.fn(async (_input: string | URL | Request, init?: RequestInit) =>
			answer(init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {}),
		);
		vi.stubGlobal("fetch", fetchMock);
		return fetchMock;
	}

	const idOf = (body: Record<string, unknown>) => (body.request as { id: string }).id;

	it.each([
		["/apps/shopping-list/items/3", "/apps/shopping-list/_trebi/bridge"],
		// The Trebi app opens an app of a paired machine below the id of the machine.
		["/m/01MAHG9KGA/apps/shopping-list/", "/m/01MAHG9KGA/apps/shopping-list/_trebi/bridge"],
	])("uses the fetch transport on the app page %s", async (page, route) => {
		const fetchMock = appPage(page, () => reply(200, ready(["db"])));
		const win = new FakeWindow();
		const bridge = new Bridge(win);
		await expect(bridge.connect()).resolves.toEqual(ready(["db"]));
		expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([route]);
		// No frame goes to a parent, also not an event of the page.
		bridge.emit("page.error", { message: "nobody listens" });
		expect(win.parent.frames).toEqual([]);
	});

	it("posts to <base>_trebi/bridge with JSON", async () => {
		const fetchMock = appPage("/apps/notes/", (body) =>
			"hello" in body
				? reply(200, ready(["user"]))
				: reply(200, response(idOf(body), { name: "Emma", role: "viewer" })),
		);
		const p = new Bridge(new FakeWindow()).request({ capability: "user", method: "get" });
		await vi.advanceTimersByTimeAsync(0);
		await expect(p).resolves.toEqual({ name: "Emma", role: "viewer" });
		const [hello, request] = fetchMock.mock.calls;
		expect(hello?.[0]).toBe("/apps/notes/_trebi/bridge");
		// The body is the shape of bridge-call with no cap.
		expect(hello?.[1]).toMatchObject({
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ hello: { v: PROTOCOL, type: "hello", runtime: "trebi.js/1" } }),
		});
		expect(request?.[0]).toBe("/apps/notes/_trebi/bridge");
		expect(request?.[1]?.body).toBe(
			JSON.stringify({
				request: { v: PROTOCOL, type: "request", id: "r1", capability: "user", method: "get" },
			}),
		);
	});

	it("maps 202 to error.held", async () => {
		appPage("/apps/notes/", (body) =>
			"hello" in body
				? reply(200, ready(["connectors"]))
				: reply(202, { outbox_id: "ob_1", inbox_id: "ib_1" }),
		);
		const p = new Bridge(new FakeWindow()).request({
			capability: "connectors",
			method: "call",
			args: { connection: "mail", operation: "send" },
		});
		const err = (await p.catch((e: unknown) => e)) as BridgeError;
		expect(err).toBeInstanceOf(BridgeError);
		expect(err.code).toBe("held");
		expect(err.message).toBe("The call is held.");
		expect(err.details).toEqual({ outbox_id: "ob_1", inbox_id: "ib_1" });
	});

	it("answers an error envelope as the error frame, with no dialog", async () => {
		const confirm = { confirm_id: "cf_1", title: "Send mail" };
		appPage("/apps/notes/", (body) =>
			"hello" in body
				? reply(200, ready(["connectors"]))
				: reply(409, {
						error: {
							code: "confirm_required",
							message: "mail.send needs the confirmation of the user",
							details: confirm,
						},
					}),
		);
		const p = new Bridge(new FakeWindow()).request({
			capability: "connectors",
			method: "call",
			args: { connection: "mail", operation: "send" },
		});
		const err = (await p.catch((e: unknown) => e)) as BridgeError;
		expect(err.code).toBe("confirm_required");
		expect(err.message).toBe("mail.send needs the confirmation of the user");
		expect(err.details).toEqual(confirm);
	});

	it("fails the handshake with the code of the route", async () => {
		appPage("/apps/notes/", () =>
			reply(401, { error: { code: "unauthorized", message: "log in to the private network" } }),
		);
		await expect(new Bridge(new FakeWindow()).connect()).rejects.toMatchObject({
			code: "unauthorized",
			message: "log in to the private network",
		});
		// A route that does not answer gives unavailable.
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => {
				throw new TypeError("Failed to fetch");
			}),
		);
		await expect(new Bridge(new FakeWindow()).connect()).rejects.toMatchObject({
			code: "unavailable",
			message: "The call did not reach the app.",
		});
	});

	it("keeps postMessage for a /a/ page", async () => {
		const fetchMock = appPage("/a/tok.sig/", () => reply(200, ready(["db"])));
		const win = new FakeWindow();
		const bridge = new Bridge(win, { helloEveryMs: 100 });
		const p = bridge.connect();
		await vi.advanceTimersByTimeAsync(100);
		expect(win.parent.ofType("hello").length).toBe(2);
		expect(fetchMock).not.toHaveBeenCalled();
		win.deliver(ready(["db"]));
		await expect(p).resolves.toMatchObject({ type: "ready" });
	});

	it("saves a downloads.save file itself and keeps the limits of a host", async () => {
		const links: string[] = [];
		vi.stubGlobal("document", {
			createElement: () => {
				const a: { download: string; href: string; click: () => void; remove: () => void } = {
					download: "",
					href: "",
					click: () => {
						links.push(`${a.download} ${a.href}`);
					},
					remove: () => {},
				};
				return a;
			},
			body: { appendChild() {} },
		});
		const fetchMock = appPage("/apps/notes/", () => reply(200, ready(["db", "downloads"])));
		const bridge = new Bridge(new FakeWindow());
		const save = (content: string, name = "notes.txt") =>
			bridge.request({
				capability: "downloads",
				method: "save",
				args: { name, mime: "text/plain", content_base64: btoa(content) },
			});
		await expect(save("hi")).resolves.toEqual({ name: "notes.txt", bytes: 2 });
		await save("hi");
		// The name of the file loses its path.
		await save("hi", "../../etc/passwd");
		expect(links).toHaveLength(3);
		expect(links[2]?.startsWith("passwd blob:")).toBe(true);
		// No call goes to the route for a download.
		expect(fetchMock).toHaveBeenCalledTimes(1);
		// The fourth save in one minute waits: nobody can ask the person.
		const err = (await save("hi").catch((e: unknown) => e)) as BridgeError;
		expect(err.code).toBe("rate_limited");
		expect(err.details?.retry_after_ms).toBeGreaterThan(0);
		expect(err.details?.retry_after_ms).toBeLessThanOrEqual(60_000);
		expect(links).toHaveLength(3);
		// A minute later the page saves again.
		await vi.advanceTimersByTimeAsync(60_000);
		await expect(save("again")).resolves.toEqual({ name: "notes.txt", bytes: 5 });
		// A file over 64 MiB is too large.
		await expect(
			bridge.request({
				capability: "downloads",
				method: "save",
				args: {
					name: "big.bin",
					mime: "application/octet-stream",
					content_base64: "A".repeat(89_478_487),
				},
			}),
		).rejects.toMatchObject({ code: "too_large" });
		expect(links).toHaveLength(4);
	});
});

describe("Trebi.use", () => {
	it("returns null for a capability that ready does not list", async () => {
		const win = new FakeWindow();
		const trebi = new TrebiRuntime(new Bridge(win));
		win.deliver(ready(["db"]));
		expect(await trebi.use("ask")).toBeNull();
		expect(await trebi.use("downloads")).toBeNull();
		expect(await trebi.use("db")).not.toBeNull();
	});

	it("returns the same object for a second use", async () => {
		const win = new FakeWindow();
		const trebi = new TrebiRuntime(new Bridge(win));
		win.deliver(ready(["db"]));
		expect(await trebi.use("db")).toBe(await trebi.use("db"));
	});

	it("returns null with no host, and the reader of data when one is set", async () => {
		const win = new FakeWindow();
		win.parent = win as unknown as FakeHost;
		const reader = { index: async () => 1, rows: async () => 2 };
		const bare = new TrebiRuntime(new Bridge(win));
		expect(await bare.use("data")).toBeNull();
		expect(await bare.use("db")).toBeNull();
		const withData = new TrebiRuntime(new Bridge(win), { data: reader });
		expect(await withData.use("db")).toBeNull();
		const data = await withData.use("data");
		expect(await data?.index("deals")).toBe(1);
		await expect(data?.list()).rejects.toMatchObject({ code: "no_host" });
	});

	it("maps a db call to a request and unwraps the record", async () => {
		const win = new FakeWindow();
		const trebi = new TrebiRuntime(new Bridge(win));
		win.deliver(ready(["db"]));
		const db = await trebi.use("db");
		const p = db?.get("notes", "k1");
		await vi.advanceTimersByTimeAsync(0);
		const [req] = win.parent.ofType("request");
		expect(req).toMatchObject({
			capability: "db",
			method: "get",
			args: { collection: "notes", key: "k1" },
		});
		win.deliver(response(req?.id as string, { record: null }));
		expect(await p).toBeNull();
	});

	it("reports the newest theme", async () => {
		const win = new FakeWindow();
		const trebi = new TrebiRuntime(new Bridge(win));
		expect(trebi.theme()).toBeNull();
		win.deliver({ v: PROTOCOL, type: "event", name: "theme", data: { mode: "light" } });
		expect(trebi.theme()).toEqual({ mode: "light" });
	});
});

describe("page.ready", () => {
	it("ready posts page.ready once", () => {
		const win = new FakeWindow();
		const trebi = new TrebiRuntime(new Bridge(win));
		trebi.ready();
		trebi.ready();
		expect(win.parent.frames.filter((f) => f.name === "page.ready")).toEqual([
			{ v: PROTOCOL, type: "event", name: "page.ready" },
		]);
	});

	/** A window for install: a document that is still loading and a load event to fire. */
	function loadingWindow(mode: string | null) {
		const win = new FakeWindow();
		const load: (() => void)[] = [];
		const page = Object.assign(win, {
			document: {
				readyState: "loading",
				getElementById: () => ({}),
				documentElement: { getAttribute: () => mode },
			},
			addEventListener(type: string, fn: (e: MessageEvent) => void) {
				if (type === "load") load.push(fn as () => void);
				else FakeWindow.prototype.addEventListener.call(win, "message", fn);
			},
		});
		return {
			win,
			page: page as unknown as Window,
			fire: () => {
				for (const f of load.splice(0)) f();
			},
		};
	}

	it("install posts page.ready at load unless data-trebi-ready is manual", () => {
		const auto = loadingWindow(null);
		install(auto.page);
		const sent = () => auto.win.parent.frames.filter((f) => f.name === "page.ready");
		expect(sent()).toHaveLength(0);
		auto.fire();
		expect(sent()).toHaveLength(1);

		const manual = loadingWindow("manual");
		const trebi = install(manual.page);
		manual.fire();
		const sentManual = () => manual.win.parent.frames.filter((f) => f.name === "page.ready");
		expect(sentManual()).toHaveLength(0);
		trebi.ready();
		expect(sentManual()).toHaveLength(1);
	});
});

describe("BridgeChat", () => {
	const setup = () => {
		const win = new FakeWindow();
		const bridge = new Bridge(win);
		win.deliver(ready(["chat"]));
		return { win, chat: new BridgeChat(bridge, "/apps/cars/") };
	};

	it("sends a message with a key", async () => {
		const { win, chat } = setup();
		const p = chat.send("cth_1", "Hello");
		await vi.advanceTimersByTimeAsync(0);
		const [req] = win.parent.ofType("request");
		expect(req).toMatchObject({
			capability: "chat",
			method: "chat.send",
			args: { thread: "cth_1", text: "Hello", idempotency_key: expect.stringMatching(/.{36}/) },
		});
		win.deliver(response(req?.id as string, { turn: 1, delivery: "prompted" }));
		await expect(p).resolves.toEqual({ turn: 1, delivery: "prompted" });
	});

	it("maps the options", async () => {
		const { win, chat } = setup();
		const p = chat.options();
		await vi.advanceTimersByTimeAsync(0);
		const [req] = win.parent.ofType("request");
		expect(req).toMatchObject({ capability: "chat", method: "chat.options" });
		const result = { options: [], tools: "read" };
		win.deliver(response(req?.id as string, result));
		await expect(p).resolves.toEqual(result);
	});
});
