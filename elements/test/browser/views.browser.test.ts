import { afterEach, beforeEach, describe, expect, it } from "vitest";
import data from "../../examples/app/car-care.views.json";
import { mountViews, start, type View } from "../../src/app/views";
import { RecordsHub } from "../../src/data/records";
import { startCarCare } from "../helpers/carCare";
import { cleanup, mount, until } from "../helpers/page";
import type { RecordsServer } from "../helpers/recordsServer";

let server: RecordsServer;
beforeEach(() => {
	history.replaceState(null, "", location.pathname + location.search);
	server = startCarCare();
});
afterEach(() => {
	cleanup();
	server.stop();
	document.querySelector("t-toast")?.remove();
});

async function open(views = data as View[]): Promise<HTMLElement> {
	const root = mount("");
	return mountViews(root, { title: "Car care", views }, RecordsHub.of(document));
}
const one = <T extends Element = HTMLElement>(el: Element | null | undefined, sel: string) =>
	el?.querySelector<T>(sel) ?? null;
const inner = (el: Element | null, sel: string) =>
	el?.shadowRoot?.querySelector<HTMLElement>(sel) ?? null;
const found = <T>(check: () => T | null | undefined) => until(check) as Promise<T>;
const go = (hash: string) => {
	location.hash = hash;
};

describe("views page", () => {
	it("mounts four nav items for the car care views", async () => {
		const app = await open();
		const items = [...(app.shadowRoot?.querySelectorAll("nav a[data-view]") ?? [])];
		expect(items.map((a) => a.textContent)).toEqual(["History", "Schedule", "Status", "Spend"]);
		await found(() => inner(one(app, "t-list"), "[part=row]"));
	});

	it("#/history/<id> shows the record in the detail slot", async () => {
		const app = await open();
		go("#/history/svc_1");
		const title = await found(() => one(app, "[slot=detail] h2")?.textContent || null);
		expect(title).toBe("Oil change");
		expect(one(app, "[slot=detail]")?.hidden).toBe(false);
	});

	it("#/history/new opens the form in a sheet and Save adds a record", async () => {
		const app = await open();
		go("#/history/new");
		const form = await found(() => one(app, "t-record-form"));
		const select = await found(() => inner(form, "select"));
		(select as HTMLSelectElement).value = "Battery";
		select.dispatchEvent(new Event("input", { bubbles: true }));
		inner(form, "[type=submit]")?.click();
		await found(
			() =>
				inner(document.querySelector("t-toast"), "span")?.textContent === "Saved Battery" || null,
		);
		expect(server.writes).toMatchObject([{ method: "POST", type: "service" }]);
		expect(location.hash).toBe("#/history");
		expect(one(app, "t-record-form")).toBeNull();
	});

	it("Delete asks first and sends the revision", async () => {
		const app = await open();
		go("#/history/svc_2");
		const remove = await found(() =>
			one<HTMLElement>(app, "[slot=detail] t-action[variant=danger]:not([hidden])"),
		);
		remove.click();
		const sheet = await found(() => one(app, 't-sheet[heading="Delete"][open]'));
		expect(server.writes).toEqual([]);
		one(sheet, "t-action[variant=danger]")?.click();
		await found(() => location.hash === "#/history" || null);
		expect(server.writes).toMatchObject([{ method: "DELETE", id: "svc_2" }]);
	});

	it("Delete of a record in use shows the daemon text", async () => {
		const app = await open();
		go("#/history/svc_2");
		(
			await found(() =>
				one<HTMLElement>(app, "[slot=detail] t-action[variant=danger]:not([hidden])"),
			)
		).click();
		server.refuse = {
			status: 409,
			body: { error: { code: "in_use", message: "2 services use this car" } },
		};
		const sheet = await found(() => one(app, 't-sheet[heading="Delete"][open]'));
		one(sheet, "t-action[variant=danger]")?.click();
		await found(
			() => one(sheet, "[role=alert]")?.textContent === "2 services use this car" || null,
		);
	});

	it("a custom view module defines its element and gets records and view", async () => {
		const source = `customElements.define("car-map", class extends HTMLElement {
			connectedCallback() { this.textContent = this.view.name + " " + typeof this.records.client; }
		});`;
		const view: View = {
			name: "Map",
			type: "custom",
			element: "car-map",
			module: `data:text/javascript,${encodeURIComponent(source)}`,
		};
		const app = await open([view]);
		expect((await found(() => one(app, "car-map"))).textContent).toBe("Map function");
	});

	it("no config shows an error state", async () => {
		const root = mount("");
		await start(root);
		expect(one(root, "t-empty")?.getAttribute("heading")).toBe("Nothing to show");
	});
});
