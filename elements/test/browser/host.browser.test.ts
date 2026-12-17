import { afterEach, describe, expect, inject, it } from "vitest";
import { PROTOCOL } from "../../src/runtime/protocol";
import { until, wait } from "../helpers/page";

// The public host page of the module. The stand-in daemon serves the runtime and the artifact
// page; a Vite middleware serves the host page itself on the origin of this test, so the test
// can read its DOM and click its dialog. The host page still frames the artifact page from
// another origin, as it does in a host.

const origin = inject("packServer");
const here = location.origin;
// The tests run in a frame of the runner page. The artifact page posts its probes to top,
// which is that runner page.
const top = window.top ?? window;

const frames: HTMLIFrameElement[] = [];
const seen: { source: unknown; data: Record<string, unknown> }[] = [];
const onProbe = (e: MessageEvent) => {
	const data = e.data as { probe?: string } | null;
	if (data?.probe) seen.push({ source: e.source, data: data as Record<string, unknown> });
};

afterEach(() => {
	top.removeEventListener("message", onProbe);
	for (const f of frames.splice(0)) f.remove();
	seen.length = 0;
});

async function registerPage(html: string, files: Record<string, string> = {}): Promise<string> {
	const id = `p${Math.random().toString(36).slice(2, 8)}`;
	const res = await fetch(`${origin}/__pages/${id}`, {
		method: "POST",
		body: JSON.stringify({ html, files }),
	});
	expect(res.status, await res.clone().text()).toBe(200);
	return id;
}

interface Opened {
	frame: HTMLIFrameElement;
	win: Window;
	doc: Document;
	id: string;
	pageId: string;
}

async function openHost(config: Record<string, unknown>, query = ""): Promise<Opened> {
	top.addEventListener("message", onProbe);
	const pageId = String(config.cap);
	const res = await fetch(`${here}/__hosts`, {
		method: "POST",
		body: JSON.stringify({ pack: origin, ...config }),
	});
	expect(res.status).toBe(200);
	const id = await res.text();
	const frame = document.createElement("iframe");
	frame.style.cssText = "width: 900px; height: 600px; border: 0";
	frames.push(frame);
	const loaded = new Promise<void>((resolve) =>
		frame.addEventListener("load", () => resolve(), { once: true }),
	);
	frame.src = `${here}/h/${id}/${query}`;
	document.body.append(frame);
	await loaded;
	await until(() => !!frame.contentDocument?.getElementById("page")?.getAttribute("src"), 10_000);
	return {
		frame,
		win: frame.contentWindow as Window,
		doc: frame.contentDocument as Document,
		id,
		pageId,
	};
}

function artifactWindow(h: Opened): Window {
	return (h.doc.getElementById("page") as HTMLIFrameElement).contentWindow as Window;
}

function probe(pageWin: Window, name: string): Record<string, unknown> | undefined {
	return seen.find((p) => p.source === pageWin && p.data.probe === name)?.data;
}

async function waitProbe(
	pageWin: Window,
	name: string,
	ms = 10_000,
): Promise<Record<string, unknown>> {
	return until(() => probe(pageWin, name), ms);
}

function readyOf(pageId: string, type = "doc"): Record<string, unknown> {
	return {
		v: PROTOCOL,
		type: "ready",
		artifact: { id: pageId, version: 1, title: "Test", type },
		capabilities: ["downloads"],
		viewer: { kind: "owner", id: "owner" },
	};
}

// A page that reports what it sees and answers nothing. It posts every frame of the host to
// the test window.
const probePage = `<!doctype html><html><head><meta charset="utf-8"><script>
window.addEventListener("message", (e) => {
	if (e.source !== parent) return;
	const f = e.data;
	if (!f || f.v !== "${PROTOCOL}") return;
	top.postMessage({ probe: "frame", frame: f }, "*");
});
let parentOk = true;
try { void parent.document; } catch (e) { parentOk = false; }
top.postMessage({ probe: "sandbox", parentOk: parentOk, origin: String(window.origin) }, "*");
fetch("/v1/ping").then(
	() => top.postMessage({ probe: "fetch", ok: true }, "*"),
	(e) => top.postMessage({ probe: "fetch", ok: false, error: String(e) }, "*"),
);
</script></head><body><p>page</p></body></html>`;

// A page that asks the host for the downloads capability. The static config answers hello.
const trebiPage = `<!doctype html><html><head><meta charset="utf-8">
<script type="module" src="/_t/elements@1/trebi.js"></script>
<script type="module">
try {
	const cap = await window.trebi.use("downloads");
	top.postMessage({ probe: "trebi", ok: cap !== null }, "*");
} catch (e) {
	top.postMessage({ probe: "trebi", ok: false, error: String(e) }, "*");
}
</script></head><body><p>page</p></body></html>`;

// A page that sends requests and reports each answer.
const requestPage = (big: boolean) => `<!doctype html><html><head><meta charset="utf-8"><script>
function ask(frame) {
	return new Promise((resolve) => {
		const onMessage = (e) => {
			if (e.source !== parent) return;
			const f = e.data;
			if (!f || f.v !== "${PROTOCOL}" || f.id !== frame.id) return;
			if (f.type !== "response" && f.type !== "error") return;
			window.removeEventListener("message", onMessage);
			resolve(f);
		};
		window.addEventListener("message", onMessage);
		parent.postMessage(frame, "*");
	});
}
(async () => {
	${
		big
			? `const big = "A".repeat(90_876_592);
	const f = await ask({ v: "${PROTOCOL}", type: "request", id: "big", capability: "downloads", method: "save", args: { name: "big.bin", mime: "application/octet-stream", content_base64: big } });
	top.postMessage({ probe: "save", n: 5, frame: f }, "*");`
			: `for (let i = 1; i <= 4; i++) {
		const f = await ask({ v: "${PROTOCOL}", type: "request", id: "d" + i, capability: "downloads", method: "save", args: { name: "f" + i + ".txt", mime: "text/plain", content_base64: "aGVsbG8=" } });
		top.postMessage({ probe: "save", n: i, frame: f }, "*");
	}`
	}
})();
</script></head><body><p>page</p></body></html>`;

describe("the public host page", () => {
	it("answers hello from the static config, so a page gets Ready and no no_host", async () => {
		const pageId = await registerPage(trebiPage);
		const h = await openHost({
			v: 1,
			page: `${origin}/a/${pageId}/`,
			cap: pageId,
			ready: readyOf(pageId),
			title: "Test",
			type: "doc",
			frames: false,
			popups: true,
		});
		const result = await waitProbe(artifactWindow(h), "trebi", 15_000);
		expect(result.ok).toBe(true);
		expect(String(result.error ?? "")).not.toContain("no_host");
	});

	it("keeps the page in a sandbox with no same origin, and the page cannot reach /v1", async () => {
		const pageId = await registerPage(probePage);
		const h = await openHost({
			v: 1,
			page: `${origin}/a/${pageId}/`,
			cap: pageId,
			ready: readyOf(pageId, "app"),
			title: "Test",
			type: "app",
			frames: false,
			popups: false,
		});
		const pageEl = h.doc.getElementById("page") as HTMLIFrameElement;
		const sandbox = pageEl.getAttribute("sandbox") ?? "";
		expect(sandbox).toContain("allow-scripts");
		expect(sandbox).not.toContain("allow-same-origin");
		const pageWin = artifactWindow(h);
		const box = await waitProbe(pageWin, "sandbox");
		expect(box.parentOk).toBe(false);
		expect(box.origin).toBe("null");
		const ping = await waitProbe(pageWin, "fetch");
		expect(ping.ok).toBe(false);
	});

	it("lets the host page call only the bridge: /v1/ping violates the CSP and the bridge answers", async () => {
		const pageId = await registerPage(probePage);
		const h = await openHost({
			v: 1,
			page: `${origin}/a/${pageId}/`,
			cap: pageId,
			bridge: `${origin}/bridge`,
			title: "Test",
			type: "app",
			frames: false,
			popups: false,
		});
		const violation = new Promise<SecurityPolicyViolationEvent>((resolve) => {
			h.win.addEventListener(
				"securitypolicyviolation",
				(e) => resolve(e as SecurityPolicyViolationEvent),
				{ once: true },
			);
		});
		await h.win.fetch("/v1/ping").then(
			() => {},
			() => {},
		);
		const event = await violation;
		expect(event.violatedDirective).toBe("connect-src");
		const res = await h.win.fetch(`${origin}/bridge`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				cap: pageId,
				hello: { v: PROTOCOL, type: "hello", runtime: "test" },
			}),
		});
		expect(res.status).toBe(200);
		const ready = (await res.json()) as { type: string };
		expect(ready.type).toBe("ready");
	});

	it("saves three files and asks before the fourth", async () => {
		const pageId = await registerPage(requestPage(false));
		const h = await openHost({
			v: 1,
			page: `${origin}/a/${pageId}/`,
			cap: pageId,
			ready: readyOf(pageId, "app"),
			title: "Test",
			type: "app",
			frames: false,
			popups: false,
		});
		const pageWin = artifactWindow(h);
		const saves: Record<string, unknown>[] = [];
		const onSave = (e: MessageEvent) => {
			if (e.source === pageWin && (e.data as { probe?: string })?.probe === "save")
				saves.push(e.data as Record<string, unknown>);
		};
		top.addEventListener("message", onSave);
		await until(() => saves.length === 3, 15_000);
		for (const s of saves) expect((s.frame as { type: string }).type).toBe("response");
		const dialog = h.doc.getElementById("confirm") as HTMLDialogElement;
		await until(() => dialog.open, 5000);
		expect((h.doc.getElementById("confirm-once") as HTMLButtonElement).textContent).toBe("Allow");
		(h.doc.getElementById("confirm-once") as HTMLButtonElement).click();
		await until(() => saves.length === 4, 15_000);
		expect(((saves[3]?.frame ?? {}) as { type: string }).type).toBe("response");
		top.removeEventListener("message", onSave);
	});

	it("refuses a download of 65 MiB", async () => {
		const pageId = await registerPage(requestPage(true));
		const h = await openHost({
			v: 1,
			page: `${origin}/a/${pageId}/`,
			cap: pageId,
			ready: readyOf(pageId, "app"),
			title: "Test",
			type: "app",
			frames: false,
			popups: false,
		});
		const answer = await waitProbe(artifactWindow(h), "save", 30_000);
		expect(answer.n).toBe(5);
		const frame = answer.frame as { type: string; error: { code: string } };
		expect(frame.type).toBe("error");
		expect(frame.error.code).toBe("too_large");
	});

	it("shows the confirm dialog on a 409 and posts decision once", async () => {
		const pageId = await registerPage(`<!doctype html><html><head><meta charset="utf-8"><script>
parent.postMessage({ v: "${PROTOCOL}", type: "request", id: "r1", capability: "db", method: "put", args: {} }, "*");
window.addEventListener("message", (e) => {
	if (e.source !== parent) return;
	const f = e.data;
	if (f && f.v === "${PROTOCOL}" && f.id === "r1" && (f.type === "response" || f.type === "error"))
		top.postMessage({ probe: "answer", frame: f }, "*");
});
</script></head><body></body></html>`);
		const h = await openHost({
			v: 1,
			page: `${origin}/a/${pageId}/`,
			cap: pageId,
			bridge: `${origin}/bridge`,
			title: "Test",
			type: "app",
			frames: false,
			popups: false,
		});
		const dialog = h.doc.getElementById("confirm") as HTMLDialogElement;
		await until(() => dialog.open, 10_000);
		expect(h.doc.getElementById("confirm-text")?.textContent).toContain("Update a deal");
		(h.doc.getElementById("confirm-once") as HTMLButtonElement).click();
		const answer = await waitProbe(artifactWindow(h), "answer", 10_000);
		expect((answer.frame as { type: string }).type).toBe("response");
		const log = (await (await fetch(`${origin}/__bridge?id=${pageId}`)).json()) as {
			body: { confirm_id?: string; decision?: string };
		}[];
		const confirm = log.find((entry) => entry.body.confirm_id === "cf_test");
		expect(confirm?.body.decision).toBe("once");
	});

	it("keeps the board of a canvas in the address", async () => {
		const pageId = await registerPage(`<!doctype html><html><head><meta charset="utf-8"><script>
parent.postMessage({ v: "${PROTOCOL}", type: "hello", runtime: "test" }, "*");
window.addEventListener("message", (e) => {
	if (e.source !== parent) return;
	const f = e.data;
	if (f && f.v === "${PROTOCOL}" && f.type === "event" && f.name === "canvas.play")
		top.postMessage({ probe: "play", data: f.data }, "*");
});
</script></head><body></body></html>`);
		const h = await openHost(
			{
				v: 1,
				page: `${origin}/a/${pageId}/`,
				cap: pageId,
				ready: readyOf(pageId, "canvas"),
				title: "Canvas",
				type: "canvas",
				frames: true,
				popups: false,
			},
			"?board=2",
		);
		const play = await waitProbe(artifactWindow(h), "play");
		expect(play.data).toEqual({ board: "2" });
	});

	it("ignores a message from a window that is not its frame", async () => {
		const pageId = await registerPage(probePage);
		const h = await openHost({
			v: 1,
			page: `${origin}/a/${pageId}/`,
			cap: pageId,
			bridge: `${origin}/bridge`,
			title: "Test",
			type: "app",
			frames: false,
			popups: false,
		});
		h.win.postMessage(
			{ v: PROTOCOL, type: "request", id: "stranger", capability: "db", method: "get", args: {} },
			"*",
		);
		await wait(500);
		const log = (await (await fetch(`${origin}/__bridge?id=${pageId}`)).json()) as {
			body: { request?: { id?: string } };
		}[];
		expect(log.some((entry) => entry.body.request?.id === "stranger")).toBe(false);
	});
});
