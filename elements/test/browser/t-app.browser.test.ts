import { page, userEvent } from "@vitest/browser/context";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../src/app/index";
import type { TApp } from "../../src/app/t-app";
import { cleanup, mount, until } from "../helpers/page";

const key = `trebi-theme:${location.pathname}`;
const root = document.documentElement;

beforeEach(async () => {
	history.replaceState(null, "", location.pathname + location.search);
	localStorage.removeItem(key);
	delete root.dataset.theme;
	await page.viewport(390, 800);
});
afterEach(cleanup);

const views = (n: number) =>
	JSON.stringify(
		Array.from({ length: n }, (_, i) => ({ id: `v${i + 1}`, label: `View ${i + 1}` })),
	);

function app(count = 3, attrs = ""): TApp {
	const host = mount(`<t-app title="Cars" nav='${views(count)}' ${attrs}></t-app>`);
	return host.querySelector("t-app") as TApp;
}

const part = (el: TApp, name: string) =>
	el.shadowRoot?.querySelector(`[part=${name}]`) as HTMLElement;
const links = (el: TApp) => [
	...(el.shadowRoot?.querySelectorAll<HTMLElement>(".items [part=nav-item]") ?? []),
];
const focusedIn = (el: TApp) => el.shadowRoot?.activeElement;
const theme = (el: TApp) => el.shadowRoot?.querySelector(".theme") as HTMLButtonElement;

describe("t-app", () => {
	it("bottom tabs below 600 px, a rail at 820 px, a side bar at 1280 px", async () => {
		const el = app();
		const box = () => part(el, "nav").getBoundingClientRect();
		expect(box().width).toBe(390);
		expect(box().bottom).toBe(800);
		expect(box().height).toBeLessThan(70);
		await page.viewport(820, 1000);
		expect([box().left, box().top, box().width, box().height]).toEqual([0, 0, 80, 1000]);
		await page.viewport(1280, 800);
		expect([box().left, box().width, box().height]).toEqual([0, 220, 800]);
	});

	it("marks the current item and moves the focus at a route change", async () => {
		const el = app();
		const routes: string[] = [];
		el.addEventListener("route", (e) => routes.push((e as CustomEvent).detail.view));
		expect(el.route.view).toBe("v1");
		expect(links(el)[0]?.getAttribute("aria-current")).toBe("page");
		links(el)[1]?.click();
		await until(() => routes[0] === "v2");
		expect(links(el).map((a) => a.getAttribute("aria-current"))).toEqual([null, "page", null]);
		expect(focusedIn(el)?.textContent).toBe("View 2");
		expect(document.title).toBe("View 2 · Cars");
	});

	it("keeps the theme per app path and follows the system in auto", async () => {
		// A theme from the server stays with no choice and no attribute.
		root.dataset.theme = "light";
		const el = app();
		expect(root.dataset.theme).toBe("light");
		const modes: string[] = [];
		el.addEventListener("theme", (e) => modes.push((e as CustomEvent).detail.mode));
		theme(el).click();
		expect(root.dataset.theme).toBe("dark");
		expect(localStorage.getItem(key)).toBe("dark");
		expect(modes).toEqual(["dark"]);
		el.remove();
		delete root.dataset.theme;
		app(3, `theme="light"`);
		expect(root.dataset.theme).toBe("dark");
		cleanup();
		localStorage.removeItem(key);
		app(3, `theme="auto"`);
		expect(root.dataset.theme).toBeUndefined();
	});

	it("shows More with the sixth item on a phone", async () => {
		const el = app(6);
		expect(links(el).map((a) => a.textContent)).toEqual([
			"View 1",
			"View 2",
			"View 3",
			"View 4",
			"More",
		]);
		links(el)[4]?.click();
		const sheet = el.shadowRoot?.querySelector("t-sheet") as HTMLElement;
		expect(sheet.hasAttribute("open")).toBe(true);
		(sheet.querySelector("a[data-view=v6]") as HTMLElement).click();
		await until(() => el.route.view === "v6");
		expect(sheet.hasAttribute("open")).toBe(false);
		await until(() => links(el)[4]?.getAttribute("aria-current") === "true");
		await page.viewport(820, 1000);
		await until(() => links(el).length === 6);
	});

	it("the detail slot covers the main area on a phone and Back clears the id", async () => {
		const el = app();
		// WebKit keeps the media result of an equal shadow style that is gone. A resize
		// with the element on the page reads it again.
		await page.viewport(820, 1000);
		await page.viewport(390, 800);
		const detail = document.createElement("div");
		detail.slot = "detail";
		detail.textContent = "Golf";
		el.addEventListener("route", () => {
			if (el.route.id) el.append(detail);
			else detail.remove();
		});
		const open = async () => {
			el.navigate({ id: "01J" });
			await until(() => el.detailOpen);
		};
		await open();
		const box = part(el, "detail").getBoundingClientRect();
		expect([box.width, box.height]).toEqual([390, 800]);
		expect(getComputedStyle(part(el, "main")).visibility).toBe("hidden");
		expect(focusedIn(el)).toBe(part(el, "back"));
		part(el, "back").click();
		await until(() => !el.detailOpen);
		expect(el.route.id).toBeUndefined();
		await open();
		await userEvent.keyboard("{Escape}");
		await until(() => !el.detailOpen);
		await page.viewport(1280, 800);
		await open();
		expect(part(el, "detail").getBoundingClientRect().width).toBeGreaterThanOrEqual(320);
		expect(getComputedStyle(part(el, "main")).visibility).toBe("visible");
	});
});
