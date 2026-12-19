import { userEvent } from "@vitest/browser/context";
import { afterEach, describe, expect, inject, it } from "vitest";
import { until } from "../helpers/page";

// The Share control of the public host page: the popover of the share, the link of a version,
// Revoke, and the keys. The stand-in daemon serves the share route of each test under its own key.

const origin = inject("packServer");
const here = location.origin;
const frames: HTMLIFrameElement[] = [];

afterEach(() => {
	for (const f of frames.splice(0)) f.remove();
});

interface Opened {
	win: Window;
	doc: Document;
	key: string;
}

const scopes = [
	{
		scope: "tailnet",
		label: "Tailnet link",
		detail: "Opens on each device of your Tailscale network",
		available: true,
	},
	{ scope: "public", label: "Public link", available: false, reason: "Needs OverSire Cloud" },
];

/** Opens the host page with the share route of a new key, around a plain page. */
async function open(share = true): Promise<Opened> {
	const pageId = `hs${Math.random().toString(36).slice(2, 8)}`;
	const res = await fetch(`${origin}/__pages/${pageId}`, {
		method: "POST",
		body: JSON.stringify({
			html: "<!doctype html><html><body><p>page</p></body></html>",
			files: {},
		}),
	});
	expect(res.status).toBe(200);
	const key = `k${Math.random().toString(36).slice(2, 8)}`;
	const posted = await fetch(`${here}/__hosts`, {
		method: "POST",
		body: JSON.stringify({
			pack: origin,
			page: `${origin}/a/${pageId}/`,
			cap: pageId,
			title: "Pricing page",
			type: "app",
			frames: false,
			popups: false,
			...(share ? { share: { url: `${origin}/__share/${key}`, version: 2, scopes } } : {}),
		}),
	});
	expect(posted.status).toBe(200);
	const frame = document.createElement("iframe");
	frame.style.cssText = "width: 900px; height: 600px; border: 0";
	frames.push(frame);
	const loaded = new Promise<void>((resolve) =>
		frame.addEventListener("load", () => resolve(), { once: true }),
	);
	frame.src = `${here}/h/${await posted.text()}/`;
	document.body.append(frame);
	await loaded;
	const doc = frame.contentDocument as Document;
	await until(() => !!doc.getElementById("page")?.getAttribute("src"), 10_000);
	return { win: frame.contentWindow as Window, doc, key };
}

/** The calls that the share route of a test got. */
async function calls(): Promise<{ key: string; method: string; version: number | null }[]> {
	return (await (await fetch(`${origin}/__share/log`)).json()) as {
		key: string;
		method: string;
		version: number | null;
	}[];
}

/** Polls an async check until it passes. `until` of the helpers takes a sync check. */
async function waitFor(check: () => Promise<boolean>, ms = 5000): Promise<void> {
	const end = Date.now() + ms;
	while (Date.now() < end) {
		if (await check()) return;
		await new Promise((r) => setTimeout(r, 20));
	}
	throw new Error("waitFor: timeout");
}

/** Opens the popover. */
async function openPopover(h: Opened): Promise<HTMLDivElement> {
	const btn = h.doc.getElementById("share") as HTMLButtonElement;
	const pop = h.doc.getElementById("share-pop") as HTMLDivElement;
	btn.click();
	await until(() => pop.hidden === false, 5000);
	// share.ts is a lazy chunk: the popover renders when it loads, then again when the list
	// arrives. Both renders replace the nodes, so the test waits for the list.
	await until(() => pop.querySelector("input, button") !== null, 5000);
	await waitFor(async () => (await calls()).some((c) => c.key === h.key && c.method === "GET"));
	await new Promise((r) => setTimeout(r, 50));
	return pop;
}

/** The button of an action of the popover. */
function action(pop: HTMLDivElement, name: string): HTMLButtonElement {
	return pop.querySelector<HTMLButtonElement>(`[data-share="${name}"]`) as HTMLButtonElement;
}

describe("the Share control of the host page", () => {
	it("Share opens the popover and makes a link", async () => {
		const h = await open();
		const btn = h.doc.getElementById("share") as HTMLButtonElement;
		expect(btn.hidden).toBe(false);
		expect((h.doc.getElementById("share-pop") as HTMLDivElement).hidden).toBe(true);
		// The clipboard of the test window: the test cannot grant the real one.
		Object.defineProperty(h.win.navigator, "clipboard", {
			value: { writeText: async () => {} },
			configurable: true,
		});
		const pop = await openPopover(h);
		expect(btn.getAttribute("aria-expanded")).toBe("true");
		expect(pop.textContent).toContain("Tailnet link");
		expect(pop.textContent).toContain("Opens on each device of your Tailscale network");
		// The scope that is off shows its reason and has no button.
		const off = pop.querySelector(".scope.off") as HTMLElement;
		expect(off.textContent).toContain("Needs OverSire Cloud");
		expect(off.querySelector("button")).toBeNull();
		// The first click makes the link.
		expect(action(pop, "make").textContent).toBe("Share link");
		action(pop, "make").click();
		await until(() => !!pop.querySelector("[data-share='copy']"), 5000);
		const link = pop.querySelector(".link a") as HTMLAnchorElement;
		expect(link.href).toContain(`/share/${h.key}/`);
		expect(pop.textContent).toContain("1 share · made 18 Dec");
		// The latest share has no version field in the answer of the host: its row reads vlatest.
		expect(pop.querySelector(".share-row span")?.textContent).toBe("vlatest");
		// Copy copies it and says so.
		const copy = action(pop, "copy");
		expect(copy.textContent).toBe("Copy");
		copy.click();
		await until(() => action(pop, "copy").textContent === "Copied", 5000);
	});

	it("Only v2 makes a link of that version", async () => {
		const h = await open();
		const pop = await openPopover(h);
		const only = pop.querySelectorAll<HTMLInputElement>("input")[1] as HTMLInputElement;
		only.click();
		await until(() => only.checked, 2000);
		action(pop, "make").click();
		await waitFor(async () => (await calls()).some((c) => c.key === h.key && c.method === "POST"));
		const made = (await calls()).filter((c) => c.key === h.key && c.method === "POST");
		expect(made.at(-1)).toEqual({ key: h.key, method: "POST", version: 2 });
		expect(pop.querySelector(".share-row span")?.textContent).toBe("v2");
	});

	it("a latest share of the list is the link of the Latest choice", async () => {
		const h = await open();
		const pop = await openPopover(h);
		action(pop, "make").click();
		await until(() => !!pop.querySelector("[data-share='copy']"), 5000);
		// The host lists the latest share with no version field: a new load of the list
		// still finds it for the Latest choice, so the link and Copy stay.
		const btn = h.doc.getElementById("share") as HTMLButtonElement;
		btn.click();
		await until(() => pop.hidden === true, 5000);
		btn.click();
		await until(() => pop.hidden === false && pop.querySelector("input, button") !== null, 5000);
		await waitFor(
			async () => (await calls()).filter((c) => c.key === h.key && c.method === "GET").length >= 2,
		);
		await until(() => !!pop.querySelector("[data-share='copy']"), 5000);
		expect(action(pop, "make")).toBeNull();
		expect(pop.querySelector(".share-row span")?.textContent).toBe("vlatest");
	});

	it("Revoke removes the share from the list", async () => {
		const h = await open();
		const pop = await openPopover(h);
		action(pop, "make").click();
		await until(() => !!pop.querySelector("[data-share='revoke']"), 5000);
		expect(pop.textContent).toContain("1 share");
		action(pop, "revoke").click();
		await waitFor(async () => pop.querySelector("[data-share='revoke']") === null);
		// With no share, the row makes one again.
		expect(pop.querySelector("[data-share='make']")).not.toBeNull();
		const revoked = (await calls()).filter((c) => c.key === h.key && c.method === "REVOKE");
		expect(revoked).toHaveLength(1);
	});

	it("a share that the host ended is not in the list again", async () => {
		const h = await open();
		const pop = await openPopover(h);
		action(pop, "make").click();
		await until(() => !!pop.querySelector("[data-share='revoke']"), 5000);
		action(pop, "revoke").click();
		await waitFor(async () => pop.querySelector("[data-share='revoke']") === null);
		// The host keeps the ended share in its list, with revokedAt. A new load of the
		// list drops it: the count, the rows and the link are the active shares only.
		const btn = h.doc.getElementById("share") as HTMLButtonElement;
		btn.click();
		await until(() => pop.hidden === true, 5000);
		btn.click();
		await until(() => pop.hidden === false && pop.querySelector("input, button") !== null, 5000);
		await waitFor(
			async () => (await calls()).filter((c) => c.key === h.key && c.method === "GET").length >= 2,
		);
		await new Promise((r) => setTimeout(r, 50));
		expect(pop.textContent).toContain("0 shares");
		expect(pop.querySelector("[data-share='revoke']")).toBeNull();
		expect(action(pop, "make").textContent).toBe("Share link");
		expect((h.doc.getElementById("banner") as HTMLElement).hidden).toBe(true);
	});

	it("the popover works with the keyboard", async () => {
		const h = await open();
		const btn = h.doc.getElementById("share") as HTMLButtonElement;
		const pop = h.doc.getElementById("share-pop") as HTMLDivElement;
		h.win.focus();
		btn.focus();
		expect(h.doc.activeElement).toBe(btn);
		await userEvent.keyboard("{Enter}");
		await until(() => pop.hidden === false, 5000);
		await waitFor(async () => (await calls()).some((c) => c.key === h.key && c.method === "GET"));
		await new Promise((r) => setTimeout(r, 50));
		// The focus is inside, on the first control.
		const radios = () => [...pop.querySelectorAll<HTMLInputElement>("input")];
		expect(h.doc.activeElement).toBe(radios()[0]);
		// Tab stays inside: Shift+Tab from the first goes to the last, Tab from the last to the first.
		await userEvent.tab({ shift: true });
		expect(h.doc.activeElement).toBe(action(pop, "make"));
		await userEvent.tab();
		expect(h.doc.activeElement).toBe(radios()[0]);
		// Escape closes the popover and the focus returns to Share.
		await userEvent.keyboard("{Escape}");
		expect(pop.hidden).toBe(true);
		expect(btn.getAttribute("aria-expanded")).toBe("false");
		expect(h.doc.activeElement).toBe(btn);
	});

	it("a share reader has no Share control", async () => {
		const h = await open(false);
		expect((h.doc.getElementById("share") as HTMLButtonElement).hidden).toBe(true);
	});
});
