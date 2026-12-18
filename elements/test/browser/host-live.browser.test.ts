import { afterEach, describe, expect, inject, it } from "vitest";
import { until, wait } from "../helpers/page";
import { pushFiles, reloadURL } from "../helpers/reload";

// The public host page of the module with a change stream: a plain page keeps its scroll
// when its files change, and a change of trebi.json loads the host page again. The page
// of the test loads live.js itself, so the stand-in daemon needs no injection.

const origin = inject("packServer");
const here = location.origin;
const top = window.top ?? window;

const frames: HTMLIFrameElement[] = [];
const probes: { source: unknown; y: number }[] = [];
const onProbe = (e: MessageEvent) => {
	const d = e.data as { probe?: string; y?: unknown } | null;
	if (d?.probe === "scroll" && typeof d.y === "number") probes.push({ source: e.source, y: d.y });
};

afterEach(() => {
	top.removeEventListener("message", onProbe);
	for (const f of frames.splice(0)) f.remove();
	probes.length = 0;
});

/** A plain page that loads live.js and scrolls on a message of the test. */
const livePage = `<!doctype html><body style="height: 4000px"><p>index</p>
<script type="module" src="/_t/elements@1/live.js"></script>
<script>
addEventListener("message", (ev) => {
	const d = ev.data;
	if (d && d.probe === "scrollto") scrollTo(0, d.y);
});
addEventListener("scroll", () => top.postMessage({ probe: "scroll", y: scrollY }, "*"));
</script></body>`;

async function registerPage(): Promise<string> {
	const id = `hl${Math.random().toString(36).slice(2, 8)}`;
	const res = await fetch(`${origin}/__pages/${id}`, {
		method: "POST",
		body: JSON.stringify({ html: livePage, files: {} }),
	});
	expect(res.status, await res.clone().text()).toBe(200);
	return id;
}

async function openHost(pageId: string, reload: string) {
	top.addEventListener("message", onProbe);
	const res = await fetch(`${here}/__hosts`, {
		method: "POST",
		body: JSON.stringify({
			pack: origin,
			page: `${origin}/a/${pageId}/`,
			cap: pageId,
			reload,
			title: "Live",
			type: "page",
			frames: false,
			popups: false,
		}),
	});
	expect(res.status).toBe(200);
	const id = await res.text();
	const frame = document.createElement("iframe");
	frame.style.cssText = "width: 900px; height: 600px; border: 0";
	frames.push(frame);
	const loaded = new Promise<void>((resolve) =>
		frame.addEventListener("load", () => resolve(), { once: true }),
	);
	frame.src = `${here}/h/${id}/`;
	document.body.append(frame);
	await loaded;
	const doc = frame.contentDocument as Document;
	await until(() => !!doc.getElementById("page")?.getAttribute("src"), 10_000);
	return {
		frame,
		win: frame.contentWindow as Window,
		doc,
		page: () => doc.getElementById("page") as HTMLIFrameElement,
	};
}

/** Waits for the stream of the host page, then sends the paths. */
async function push(reload: string, paths: string[]): Promise<void> {
	const end = Date.now() + 10_000;
	for (;;) {
		try {
			await pushFiles(reload, paths);
			return;
		} catch (err) {
			if (Date.now() > end) throw err;
			await wait(50);
		}
	}
}

describe("host page live changes", () => {
	it("a page keeps its scroll on files", async () => {
		const pageId = await registerPage();
		const reload = `r${Math.random().toString(36).slice(2, 8)}`;
		const h = await openHost(pageId, reloadURL(reload));
		const first = h.page().contentWindow as Window;
		first.postMessage({ probe: "scrollto", y: 800 }, "*");
		await until(() => probes.some((p) => p.source === first && p.y === 800), 10_000);
		await wait(300);
		await push(reload, ["index.html"]);
		await until(() => h.page().contentWindow !== first, 10_000);
		const second = h.page().contentWindow as Window;
		await until(() => probes.some((p) => p.source === second && p.y === 800), 10_000);
	});

	it("trebi.json in files loads the host page again", async () => {
		const pageId = await registerPage();
		const reload = `r${Math.random().toString(36).slice(2, 8)}`;
		const h = await openHost(pageId, reloadURL(reload));
		(h.win as unknown as { marker?: number }).marker = 1;
		await push(reload, ["trebi.json"]);
		await until(() => (h.win as unknown as { marker?: number }).marker === undefined, 10_000);
		expect((h.win as unknown as { marker?: number }).marker).toBeUndefined();
	});
});
