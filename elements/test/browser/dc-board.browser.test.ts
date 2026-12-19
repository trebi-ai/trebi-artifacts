import { afterEach, beforeEach, describe, expect, inject, it } from "vitest";
import { parseBoard, serialize } from "../../kits/react/src/dc/template";
import type { BoardSpec, CanvasDoc } from "../../src/canvas/camera";
import { type CanvasHost, CanvasViewer } from "../../src/canvas/canvas";
import type { HostEventData, PageEventData } from "../../src/runtime/protocol";
import { installDefaults } from "../../src/runtime/theme";
import { top } from "../helpers/live";
import { until, wait } from "../helpers/page";

// A Design board (.dc.html) in the viewer: the reader of the react pack renders the template
// with the values of the logic class, a click keeps the state, a dc-import mounts the sibling
// board, a link moves Play, a template change patches in place, and pages show one at a time.

const origin = inject("packServer");

const IMPORT_MAP =
	'{"imports":{"react":"/_t/react@1/react.js","react/jsx-runtime":"/_t/react@1/jsx-runtime.js","react-dom":"/_t/react@1/react-dom.js","react-dom/client":"/_t/react@1/react-dom-client.js"}}';

/**
 * The probe of a board page: it answers the test with its text, the text of nodes that the
 * test names, the count of the nodes of the reader, and the last change that a jump showed,
 * and it clicks or presses what the test names. The frames are sandboxed, so the test cannot
 * read their DOM: the probe posts to top, as the probe of the live pages does.
 */
const PROBE = `<script>
window.__jump = null;
addEventListener("message", (ev) => {
	const d = ev.data;
	if (d?.v === "trebi-artifact/1" && d.type === "event" && d.name === "live.jump") window.__jump = (d.data && d.data.target) || null;
	if (d?.cmd === "key") dispatchEvent(new KeyboardEvent("keydown", { key: d.key, bubbles: true, cancelable: true }));
	if (d?.cmd === "click") { const el = document.querySelector(d.sel); if (el) el.click(); }
	if (d?.cmd !== "probe") return;
	const pick = (sel) => { const el = document.querySelector(sel); return el ? el.textContent : null; };
	const picks = {};
	for (const s of d.selectors || []) picks[s] = pick(s);
	top.postMessage({ probe: "dc", text: document.body ? document.body.textContent : "", picks, jump: window.__jump, ids: document.querySelectorAll("[data-dc-id]").length, xdc: !!document.querySelector("x-dc") }, "*");
});
</script>`;

/** A Design board page as the daemon serves it: support.js is gone, the reader and board.js are in. */
const dcBoard = (title: string, body: string, script: string): string =>
	`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><style>x-dc{display:none}</style><script type="importmap">${IMPORT_MAP}</script><script type="module" src="/_t/react@1/dc.js"></script><script type="module" src="/_t/elements@1/board.js"></script>${PROBE}</head><body><x-dc>${body}</x-dc><script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":800,"height":600}}'>${script}</script></body></html>`;

const MAIN_BODY = `<helmet><style>body{margin:0;font-family:system-ui,sans-serif}</style></helmet>
<div style="padding:24px">
<h1>{{title}}</h1>
<sc-for list="{{dishes}}" as="dish" hint-placeholder-count="3">
<dc-import name="Card" dish-title="{{dish.title}}" price="{{dish.price}}" picked="{{dish.picked}}" on-pick="{{dish.pick}}" hint-size="240px,120px"></dc-import>
</sc-for>
<sc-if value="{{showNote}}" hint="A note"><p id="note">{{note}}</p></sc-if>
<p><a href="Orders.dc.html">Orders</a> · <a href="/">Root</a> · <a href="https://example.com/menu">Example</a></p>
</div>`;

const MAIN_SCRIPT = `class Component extends DCLogic {
  constructor(p) { super(p); this.state = { picked: 'Risotto' }; }
  renderVals() {
    const picked = this.state.picked;
    const dish = (title, price) => ({ title, price, picked: picked === title, pick: () => this.setState({ picked: title }) });
    return {
      title: 'Spring menu',
      showNote: true,
      note: 'Picked: ' + picked,
      dishes: [dish('Risotto', '$18'), dish('Tagliatelle', '$16')]
    };
  }
}`;

const CARD_BODY = `<div style="border:1px solid #ccc;border-radius:8px;padding:12px;margin:6px 0">
<strong>{{dishTitle}}</strong> <span>{{price}}</span>
<button type="button" onClick="{{onPick}}" data-card="{{dishTitle}}">{{label}}</button>
</div>`;

const CARD_SCRIPT = `class Component extends DCLogic {
  renderVals() {
    return { dishTitle: this.props.dishTitle, price: this.props.price, label: this.props.picked ? 'Picked' : 'Pick', onPick: this.props.onPick };
  }
}`;

const mainBoard = (body = MAIN_BODY): string => dcBoard("Spring menu", body, MAIN_SCRIPT);
const cardBoard = (): string => dcBoard("Card", CARD_BODY, CARD_SCRIPT);
const ordersBoard = (): string =>
	dcBoard("Orders", "<h1>Orders board</h1>", "class Component extends DCLogic {}");

/** The state of a board page, as its probe reports it. */
interface DCState {
	text: string;
	picks: Record<string, string | null>;
	jump: string | null;
	ids: number;
	xdc: boolean;
}

/** Reads the state of a board frame through its probe. The probe goes again every 100 ms. */
function read(f: HTMLIFrameElement, selectors: string[] = [], ms = 5000): Promise<DCState> {
	return new Promise((resolve, reject) => {
		const win = f.contentWindow;
		if (!win) return reject(new Error("probe: the board has no frame"));
		const done = () => {
			clearTimeout(timer);
			clearInterval(tick);
			top.removeEventListener("message", on);
		};
		const on = (e: MessageEvent) => {
			if (e.source !== win || e.data?.probe !== "dc") return;
			done();
			resolve(e.data as DCState);
		};
		const timer = setTimeout(() => {
			done();
			reject(new Error("probe: the board did not answer"));
		}, ms);
		const tick = setInterval(() => win.postMessage({ cmd: "probe", selectors }, "*"), 100);
		top.addEventListener("message", on);
		win.postMessage({ cmd: "probe", selectors }, "*");
	});
}

/** Reads a board again until its state passes the check. */
async function untilBoard(
	f: HTMLIFrameElement,
	check: (s: DCState) => boolean,
	selectors: string[] = [],
	ms = 10_000,
): Promise<DCState> {
	const end = Date.now() + ms;
	for (;;) {
		const s = await read(f, selectors, Math.max(200, end - Date.now()));
		// The raw page holds the source of the logic class, so its text names the dishes too.
		// The reader has drawn only when it removed x-dc and gave the nodes their ids.
		if (!s.xdc && s.ids > 0 && check(s)) return s;
		if (Date.now() > end) throw new Error(`untilBoard: timeout, last ${JSON.stringify(s)}`);
		await wait(50);
	}
}

/** Registers or replaces the files of a canvas on the stand-in daemon. */
async function setFiles(id: string, files: Record<string, string>): Promise<void> {
	const res = await fetch(`${origin}/__pages/${id}`, {
		method: "POST",
		body: JSON.stringify({ html: "<!doctype html><body>index</body>", files, frames: true }),
	});
	expect(res.status, await res.clone().text()).toBe(200);
}

/** A stand-in for the host of the viewer: it records the events of the viewer and sends its own. */
function hostStub() {
	const sent: { name: string; data: unknown }[] = [];
	const listeners = new Map<string, ((data: unknown) => void)[]>();
	const host: CanvasHost = {
		emit: (name, data) => {
			sent.push({ name, data });
		},
		on: (name, fn) => {
			const list = listeners.get(name) ?? [];
			list.push(fn as (data: unknown) => void);
			listeners.set(name, list);
			return () =>
				listeners.set(
					name,
					(listeners.get(name) ?? []).filter((f) => f !== fn),
				);
		},
	};
	return {
		host,
		events: (name: string) => sent.filter((e) => e.name === name),
		send: <N extends keyof HostEventData>(name: N, data: HostEventData[N]) => {
			for (const fn of [...(listeners.get(name) ?? [])]) fn(data);
		},
	};
}

const doc = (
	boards: Record<string, BoardSpec>,
	order?: string[],
	pages?: CanvasDoc["pages"],
	launch?: CanvasDoc["launch"],
): CanvasDoc => ({ v: 3, boards, order, pages, launch });

type Sent = { name: string; data: PageEventData["page.patched"] };

const hosts: HTMLElement[] = [];
const viewers: CanvasViewer[] = [];
const stops: (() => void)[] = [];
/** The windows of the frames that said page.live. */
let live: Set<MessageEventSource>;

beforeEach(() => {
	installDefaults();
	live = new Set();
	const onMessage = (e: MessageEvent) => {
		const d = e.data as { v?: unknown; type?: unknown; name?: unknown } | null;
		if (d?.v === "trebi-artifact/1" && d.type === "event" && d.name === "page.live")
			live.add(e.source as MessageEventSource);
	};
	window.addEventListener("message", onMessage);
	stops.push(() => window.removeEventListener("message", onMessage));
});
afterEach(() => {
	for (const s of stops.splice(0)) s();
	for (const v of viewers.splice(0)) v.destroy();
	for (const h of hosts.splice(0)) h.remove();
});

/** Makes a viewer on a page of the stand-in daemon, with canvas.json and its boards. */
async function open(files: Record<string, string>, host: CanvasHost | null = null) {
	const id = `dc${Math.random().toString(36).slice(2, 8)}`;
	await setFiles(id, files);
	const el = document.createElement("div");
	el.style.cssText = "width: 1000px; height: 700px;";
	document.body.append(el);
	hosts.push(el);
	const viewer = new CanvasViewer(el, { base: new URL(`${origin}/a/${id}/`), host });
	viewers.push(viewer);
	await viewer.load();
	const root = el.shadowRoot as ShadowRoot;
	const frame = (path: string) =>
		root.querySelector(`[data-board="${path}"] iframe`) as HTMLIFrameElement | null;
	const stage = () => root.querySelector(".ps iframe") as HTMLIFrameElement | null;
	return {
		id,
		viewer,
		root,
		board: (path: string) => root.querySelector(`[data-board="${path}"]`) as HTMLElement | null,
		frame,
		stage,
		waitFrame: (path: string) => until(() => frame(path), 10_000),
		isLive: (f: HTMLIFrameElement) => until(() => live.has(f.contentWindow as Window), 10_000),
	};
}

const click = (f: HTMLIFrameElement | null | undefined, sel: string): void =>
	f?.contentWindow?.postMessage({ cmd: "click", sel }, "*");

describe("a Design board", () => {
	it("reads a .dc.html text: the tree, the script and the props", () => {
		const board =
			parseBoard(`<!doctype html><html><head><script src="./support.js"></script></head><body>
<x-dc><helmet><style>b{color:red}</style></helmet><h1>{{title}}</h1><p>{{ $index }}</p></x-dc>
<script type="text/x-dc" data-dc-script data-props='{"theme":{"editor":"enum","default":"dark"},"$preview":{"width":800,"height":600}}'>class Component extends DCLogic {}</script>
</body></html>`);
		expect(board?.script).toBe("class Component extends DCLogic {}");
		expect(board?.props).toEqual({ theme: "dark" });
		expect(board?.tree.length).toBe(2);
		expect(serialize(board?.tree ?? [])).toBe("e(h1[]t({{title}}))e(p[]t({{$index}}))");
		expect(parseBoard("<p>plain</p>")).toBeNull();
	});

	it("renders the example of the format", async () => {
		const c = await open({
			"canvas.json": JSON.stringify(
				doc({ "Main.dc.html": { x: 0, y: 0, w: 800, h: 600 } }, ["Main.dc.html"]),
			),
			"Main.dc.html": mainBoard(),
			"Card.dc.html": cardBoard(),
			"Orders.dc.html": ordersBoard(),
		});
		const f = await c.waitFrame("Main.dc.html");
		const s = await untilBoard(
			f,
			(s) => s.text.includes("Risotto") && s.text.includes("Tagliatelle"),
			["#note", '[data-card="Risotto"]', '[data-card="Tagliatelle"]'],
		);
		expect(s.text).toContain("Spring menu");
		expect(s.text).toContain("$18");
		// The template and its script are gone: the reader rendered the board.
		expect(s.xdc).toBe(false);
		expect(s.ids).toBeGreaterThan(5);
		// The holes, the loop and the condition read the values of the logic class.
		expect(s.picks["#note"]).toBe("Picked: Risotto");
		expect(s.picks['[data-card="Risotto"]']).toBe("Picked");
		expect(s.picks['[data-card="Tagliatelle"]']).toBe("Pick");
	});

	it("a click handler changes the state and the board renders again", async () => {
		const c = await open({
			"canvas.json": JSON.stringify(
				doc({ "Main.dc.html": { x: 0, y: 0, w: 800, h: 600 } }, ["Main.dc.html"]),
			),
			"Main.dc.html": mainBoard(),
			"Card.dc.html": cardBoard(),
		});
		const f = await c.waitFrame("Main.dc.html");
		const tagliatelle = '[data-card="Tagliatelle"]';
		const risotto = '[data-card="Risotto"]';
		await untilBoard(f, (s) => s.text.includes("Tagliatelle"));
		click(f, tagliatelle);
		const s = await untilBoard(f, (s) => s.text.includes("Picked: Tagliatelle"), [
			"#note",
			tagliatelle,
			risotto,
		]);
		// The same component renders again: the state of the class changed.
		expect(c.frame("Main.dc.html")).toBe(f);
		expect(s.picks[tagliatelle]).toBe("Picked");
		expect(s.picks[risotto]).toBe("Pick");
	});

	it("a dc-import mounts the sibling board", async () => {
		const c = await open({
			"canvas.json": JSON.stringify(
				doc({ "Wrap.dc.html": { x: 0, y: 0, w: 400, h: 300 } }, ["Wrap.dc.html"]),
			),
			"Wrap.dc.html": dcBoard(
				"Wrap",
				'<dc-import name="Card" dish-title="Risotto" price="$18" picked="true" hint-size="240px,120px"></dc-import>',
				"class Component extends DCLogic {}",
			),
			"Card.dc.html": cardBoard(),
		});
		const f = await c.waitFrame("Wrap.dc.html");
		const s = await untilBoard(f, (s) => s.text.includes("Risotto"), ["[data-card]"]);
		// The attributes became props, kebab to camel.
		expect(s.text).toContain("$18");
		expect(s.picks["[data-card]"]).toBe("Picked");
	});

	it("a link to another board moves Play to it", async () => {
		const c = await open({
			"canvas.json": JSON.stringify(
				doc(
					{
						"Main.dc.html": { x: 0, y: 0, w: 800, h: 600 },
						"Orders.dc.html": { x: 900, y: 0, w: 400, h: 300 },
					},
					["Main.dc.html", "Orders.dc.html"],
				),
			),
			"Main.dc.html": mainBoard(),
			"Card.dc.html": cardBoard(),
			"Orders.dc.html": ordersBoard(),
		});
		c.viewer.play("Main.dc.html");
		const stage = await until(() => c.stage(), 10_000);
		await untilBoard(stage, (s) => s.text.includes("Spring menu"));
		click(stage, 'a[href="Orders.dc.html"]');
		await until(() => c.viewer.playing === "Orders.dc.html", 5000);
		const next = await until(() => {
			const f = c.stage();
			return f && f !== stage ? f : false;
		}, 10_000);
		await untilBoard(next, (s) => s.text.includes("Orders board"));
	});

	it("a template change patches the board and keeps the state", async () => {
		const stub = hostStub();
		const files = {
			"canvas.json": JSON.stringify(
				doc({ "Main.dc.html": { x: 0, y: 0, w: 800, h: 600 } }, ["Main.dc.html"]),
			),
			"Card.dc.html": cardBoard(),
		};
		const c = await open({ ...files, "Main.dc.html": mainBoard() }, stub.host);
		c.viewer.play("Main.dc.html");
		const stage = await until(() => c.stage(), 10_000);
		await c.isLive(stage);
		await untilBoard(stage, (s) => s.text.includes("Tagliatelle"));
		click(stage, '[data-card="Tagliatelle"]');
		await untilBoard(stage, (s) => s.text.includes("Picked: Tagliatelle"));
		await setFiles(c.id, {
			...files,
			"Main.dc.html": mainBoard(MAIN_BODY.replace("<h1>{{title}}</h1>", "<h1>{{title}} v2</h1>")),
		});
		await c.viewer.apply(["Main.dc.html"]);
		const s = await untilBoard(stage, (s) => s.text.includes("Spring menu v2"), ["#note"]);
		// The same frame and the same component: the state stays.
		expect(c.stage()).toBe(stage);
		expect(s.picks["#note"]).toBe("Picked: Tagliatelle");
		const patched = (await until(() => stub.events("page.patched")[0], 10_000)) as Sent;
		expect(patched.data.board).toBe("Main.dc.html");
	});

	it("the page switcher shows only the boards of the page", async () => {
		const c = await open({
			"canvas.json": JSON.stringify(
				doc(
					{
						"Main.dc.html": { x: 0, y: 0, w: 400, h: 300, page: "menu" },
						"Orders.dc.html": { x: 500, y: 0, w: 400, h: 300, page: "orders" },
					},
					["Main.dc.html", "Orders.dc.html"],
					[
						{ id: "menu", name: "Menu" },
						{ id: "orders", name: "Orders" },
					],
				),
			),
			"Main.dc.html": mainBoard(),
			"Card.dc.html": cardBoard(),
			"Orders.dc.html": ordersBoard(),
		});
		const select = (await until(
			() => c.root.querySelector(".zc select") as HTMLSelectElement | null,
			10_000,
		)) as HTMLSelectElement;
		expect([...select.options].map((o) => o.value)).toEqual(["menu", "orders"]);
		expect(c.viewer.page).toBe("menu");
		expect(c.board("Main.dc.html")).not.toBeNull();
		expect(c.board("Orders.dc.html")).toBeNull();
		select.value = "orders";
		select.dispatchEvent(new Event("change"));
		expect(c.viewer.page).toBe("orders");
		expect(c.board("Orders.dc.html")).not.toBeNull();
		expect(c.board("Main.dc.html")).toBeNull();
		// A board of another page shows that page first.
		c.viewer.play("Main.dc.html");
		await until(() => c.viewer.playing === "Main.dc.html", 5000);
		expect(c.viewer.page).toBe("menu");
	});

	it("the launch view opens the board of its page", async () => {
		const c = await open({
			"canvas.json": JSON.stringify(
				doc(
					{
						"Main.dc.html": { x: 0, y: 0, w: 400, h: 300, page: "menu" },
						"Orders.dc.html": { x: 500, y: 0, w: 400, h: 300, page: "orders" },
					},
					["Main.dc.html", "Orders.dc.html"],
					[
						{ id: "menu", name: "Menu" },
						{ id: "orders", name: "Orders" },
					],
					{ view: "focused", file: "Orders.dc.html", page: "orders" },
				),
			),
			"Main.dc.html": mainBoard(),
			"Card.dc.html": cardBoard(),
			"Orders.dc.html": ordersBoard(),
		});
		expect(c.viewer.page).toBe("orders");
		expect(c.viewer.playing).toBe("Orders.dc.html");
		const stage = await until(() => c.stage(), 10_000);
		await untilBoard(stage, (s) => s.text.includes("Orders board"));
	});
});
