// The pages of the tests of the live view. A test writes the files of a page id on the stand-in
// daemon, opens the public host page around it, and reads the state of the page with a probe:
// the page is on the origin of the pack server, so a test cannot reach into its DOM.
import { expect, inject } from "vitest";
import { reloadURL } from "./reload";

const origin = inject("packServer");
/** The window that the page posts its probes to. */
export const top = window.top ?? window;

/** The script of a page of a test: it answers the commands of the test and posts its state to top. */
const PROBE = `<script>
window.__id = Math.random().toString(36).slice(2);
window.__theme = "";
const anchor = () => document.querySelector("[data-anchor]");
addEventListener("message", (ev) => {
	const d = ev.data;
	if (!d || typeof d.cmd !== "string") return;
	if (d.cmd === "scrollto") scrollTo(0, d.y);
	if (d.cmd === "anchor") scrollTo(0, anchor().getBoundingClientRect().top + scrollY - 100);
	if (d.cmd === "hello") parent.postMessage({ v: "trebi-artifact/1", type: "hello", runtime: "test" }, "*");
	if (d.cmd !== "probe") return;
	const a = anchor();
	const watch = document.querySelector("[data-watch]");
	const img = document.querySelector("img");
	top.postMessage({
		probe: "state",
		id: window.__id,
		y: scrollY,
		ring: !!document.querySelector(".live-ring"),
		at: a ? Math.round(a.getBoundingClientRect().top) : null,
		text: watch ? watch.textContent : null,
		made: !!document.getElementById("made"),
		color: getComputedStyle(document.body).color,
		img: img ? img.getAttribute("src") : null,
		theme: window.__theme,
	}, "*");
});
addEventListener("message", (ev) => {
	const d = ev.data;
	if (d && d.v === "trebi-artifact/1" && d.type === "event" && d.name === "theme")
		window.__theme = d.data.mode;
});
top.postMessage({ probe: "loaded", id: window.__id }, "*");
</script>`;

/** A plain page of a test: the head and the body that the test gives, live.js, and the probe. */
export function livePage(head: string, body: string): string {
	return `<!doctype html><html><head>${head}<script type="module" src="/_t/elements@1/live.js"></script></head><body>${body}${PROBE}</body></html>`;
}

/** Writes the files of a page id. `index.html` is the entry; the other names are the files of the page. */
export async function writePage(id: string, files: Record<string, string>): Promise<void> {
	const extra: Record<string, string> = {};
	for (const [name, text] of Object.entries(files)) if (name !== "index.html") extra[name] = text;
	const res = await fetch(`${origin}/__pages/${id}`, {
		method: "POST",
		body: JSON.stringify({ html: files["index.html"] ?? "", files: extra }),
	});
	expect(res.status, await res.clone().text()).toBe(200);
}

export interface Probe {
	id: string;
	y: number;
	ring: boolean;
	at: number | null;
	text: string | null;
	made: boolean;
	color: string;
	img: string | null;
	theme: string;
}

/** Reads the state of a page. `win` is the window of the page. The probe goes again every 100 ms: a page that is still loading does not answer. */
export function probe(win: Window, ms = 5000): Promise<Probe> {
	return new Promise((resolve, reject) => {
		const timer = setTimeout(() => {
			top.removeEventListener("message", on);
			clearInterval(tick);
			reject(new Error("probe: the page did not answer"));
		}, ms);
		const on = (e: MessageEvent) => {
			// The files of a run share this top window: the state of another page is not ours.
			if (e.source !== win) return;
			const d = e.data as { probe?: string } | null;
			if (d?.probe !== "state") return;
			clearTimeout(timer);
			clearInterval(tick);
			top.removeEventListener("message", on);
			resolve(e.data as Probe);
		};
		top.addEventListener("message", on);
		const tick = setInterval(() => win.postMessage({ cmd: "probe" }, "*"), 100);
		win.postMessage({ cmd: "probe" }, "*");
	});
}

/** Sends a command to a page that answers, then reads its state. `ms` is a wait before the reading. */
export async function ask(win: Window, cmd: string, ms = 0): Promise<Probe> {
	await probe(win);
	win.postMessage({ cmd }, "*");
	if (ms > 0) await new Promise((r) => setTimeout(r, ms));
	return probe(win);
}

/**
 * Waits until the page patches itself: a change of its own file no longer loads a new frame. The
 * host ends its wait for a page 500 ms after the load of the frame, and a change that came while
 * the page was not live loads a new frame then: each round waits for that first.
 */
export async function live(
	h: { doc: Document; page: () => Element; push: (paths: string[]) => Promise<void> },
	ms = 10_000,
): Promise<void> {
	const end = Date.now() + ms;
	for (;;) {
		await waitFor(
			() => h.doc.getElementById("shell")?.getAttribute("aria-busy") === "false",
			Math.max(1, end - Date.now()),
		);
		const first = h.page();
		await h.push(["index.html"]);
		await new Promise((r) => setTimeout(r, 800));
		if (h.page() === first) return;
		if (Date.now() > end) throw new Error("live: the page never said page.live");
	}
}

/** Reads the state of a page when it stops moving: two probes that agree on the place. */
export async function settled(win: Window, ms = 10_000): Promise<Probe> {
	const end = Date.now() + ms;
	let last: Probe | null = null;
	for (;;) {
		const p = await probe(win, 300).catch(() => null);
		if (p && last && p.at === last.at && p.y === last.y) return p;
		last = p;
		if (Date.now() > end) {
			if (p) return p;
			throw new Error("settled: the page did not answer");
		}
		await new Promise((r) => setTimeout(r, 150));
	}
}

export interface Host {
	frame: HTMLIFrameElement;
	win: Window;
	doc: Document;
	page: () => HTMLIFrameElement;
}

/** Reads the events of the host that the page of a host page gets, while `run` goes. The page posts each one to top as {host, data}. */
export async function eventsOf(
	run: () => Promise<void>,
): Promise<{ host: string; data: unknown }[]> {
	const got: { host: string; data: unknown }[] = [];
	const onHost = (e: MessageEvent) => {
		if (e.data?.host) got.push(e.data as { host: string; data: unknown });
	};
	top.addEventListener("message", onHost);
	try {
		await run();
	} finally {
		top.removeEventListener("message", onHost);
	}
	return got;
}

/** The change stream of a host page of a test. */
export function stream(id: string): string {
	return reloadURL(id);
}

/** What a host page of a test adds to its config. `config` holds the other fields, for example the comments route or the timeline. */
export interface HostExtra {
	ready?: unknown;
	type?: string;
	config?: Record<string, unknown>;
	/** The query of the address of the host page, for example "?comment=1". */
	search?: string;
}

/** POSTs the config of a host page and gives its id. */
export async function makeHost(
	pageId: string,
	reload: string,
	extra: HostExtra = {},
): Promise<string> {
	const res = await fetch(`${location.origin}/__hosts`, {
		method: "POST",
		body: JSON.stringify({
			pack: origin,
			page: `${origin}/a/${pageId}/`,
			cap: pageId,
			reload,
			title: "Live",
			type: extra.type ?? "page",
			frames: false,
			popups: false,
			...(extra.ready ? { ready: extra.ready } : {}),
			...extra.config,
		}),
	});
	expect(res.status).toBe(200);
	return res.text();
}

/** Opens the public host page of a config in a new frame, and waits for its load. The caller removes the frame. */
export async function openHost(
	pageId: string,
	reload: string,
	extra: HostExtra = {},
): Promise<Host> {
	const id = await makeHost(pageId, reload, extra);
	const frame = document.createElement("iframe");
	frame.style.cssText = "width: 900px; height: 600px; border: 0";
	const loaded = new Promise<void>((resolve) =>
		frame.addEventListener("load", () => resolve(), { once: true }),
	);
	frame.src = `${location.origin}/h/${id}/${extra.search ?? ""}`;
	document.body.append(frame);
	await loaded;
	const doc = frame.contentDocument as Document;
	await waitFor(() => !!doc.getElementById("page")?.getAttribute("src"), 10_000);
	return {
		frame,
		win: frame.contentWindow as Window,
		doc,
		page: () => doc.getElementById("page") as HTMLIFrameElement,
	};
}

/** Waits for the check to return a value that is not false, null or undefined. */
export async function waitFor<T>(
	check: () => T | false | null | undefined | Promise<T | false | null | undefined>,
	ms = 5000,
): Promise<T> {
	const end = Date.now() + ms;
	for (;;) {
		const v = await check();
		if (v) return v as T;
		if (Date.now() > end) throw new Error("waitFor: timeout");
		await new Promise((r) => setTimeout(r, 20));
	}
}
