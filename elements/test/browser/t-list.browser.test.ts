import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../src/app/index";
import { cleanup, mount, once, ready, textOf, until } from "../helpers/page";
import { RecordsServer, record } from "../helpers/recordsServer";

let server: RecordsServer;
const services = ["Oil", "Tires", "Brakes"].map((kind, i) =>
	record("service", `rec_${i}`, { kind, car: "rec_car", cost: 100 + i }),
);

beforeEach(() => {
	server = RecordsServer.start([record("car", "rec_car", { name: "Blue Gol" }), ...services]);
});
afterEach(() => {
	cleanup();
	server.stop();
});

const list = (attrs: string) =>
	mount(`<t-list records="service" sort="kind" ${attrs}></t-list>`).querySelector(
		"t-list",
	) as HTMLElement;
const all = (el: Element, sel: string) => [
	...(el.shadowRoot?.querySelectorAll<HTMLElement>(sel) ?? []),
];
const titles = (el: Element) => all(el, "[part=title]").map((t) => t.textContent);

describe("t-list", () => {
	it("rows come from the records and keep data-row", async () => {
		const el = list('subtitle-field="car" value-field="cost" href="#/history/{id}"');
		await ready(el);
		expect(titles(el)).toEqual(["Brakes", "Oil", "Tires"]);
		const rows = all(el, "[part=row]");
		expect(rows.map((r) => r.dataset.row)).toEqual(["rec_2", "rec_0", "rec_1"]);
		expect(rows[0]?.getAttribute("href")).toBe("#/history/rec_2");
		expect(rows[0]?.getBoundingClientRect().height).toBeGreaterThanOrEqual(48);
		expect(rows[0]?.textContent).toContain("Blue Gol");
		const opened = new Promise<CustomEvent>((done) =>
			el.addEventListener("open", (e) => done(e as CustomEvent), { once: true }),
		);
		rows[0]?.addEventListener("click", (e) => e.preventDefault());
		rows[0]?.click();
		expect((await opened).detail).toMatchObject({ id: "rec_2", row: { kind: "Brakes" } });
	});

	it("group shows a heading per value", async () => {
		const el = list('group="car"');
		await ready(el);
		expect(all(el, "[part=group-heading]").map((h) => h.textContent)).toEqual(["Blue Gol"]);
		expect(all(el, "[part=group] [part=row]")).toHaveLength(3);
	});

	it("Show more reads the next page", async () => {
		const el = list('page-size="2"');
		await ready(el);
		expect(titles(el)).toHaveLength(2);
		(all(el, "[part=more]")[0] as HTMLElement).click();
		await until(() => titles(el).length === 3);
		expect(server.lists.at(-1)?.get("cursor")).toBe("2");
		expect(all(el, "[part=more]")).toHaveLength(0);
	});

	it("a live change reads again", async () => {
		const el = list("");
		await ready(el);
		server.items.service?.push(record("service", "rec_9", { kind: "Alignment" }));
		server.push("service", "rec_9", "added");
		await until(() => titles(el).length === 4);
	});

	it("the empty state shows empty-text", async () => {
		const el = list(`where='{"kind":"Wash"}' empty-text="No services yet"`);
		await ready(el, "empty");
		expect(el.shadowRoot?.querySelector("t-empty")?.getAttribute("heading")).toBe(
			"No services yet",
		);
	});

	it("shows literal items", async () => {
		const host = mount(`<t-list items='[{"key":"a","title":"One","value":"2"}]'></t-list>`);
		const el = host.querySelector("t-list") as HTMLElement;
		await once(el, "load");
		expect(textOf(el)).toContain("One");
	});

	it("a t-table with records reads the same records", async () => {
		const host = mount('<t-table records="service" columns="kind,cost"></t-table>');
		const el = host.querySelector("t-table") as HTMLElement;
		await ready(el);
		expect(textOf(el)).toContain("Tires");
	});
});
