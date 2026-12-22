import { userEvent } from "@vitest/browser/context";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DataRegistry } from "../../src/data/registry";
import type { Column, Row } from "../../src/data/types";
import type { TTable } from "../../src/elements/t-table";
import { installDefaults } from "../../src/runtime/theme";
import "../../src/index";
import { cleanup, mount, once, ready, rowsReader, until, wait } from "../helpers/page";
import { RecordsServer, record } from "../helpers/recordsServer";
import { dealColumns, dealRows } from "../helpers/rows";

beforeEach(() => installDefaults());
afterEach(cleanup);

const scrollOf = (t: TTable) => t.shadowRoot?.querySelector("[part=scroll]") as HTMLElement;

describe("t-table", () => {
	it("loads the next page at the end of the scroll", async () => {
		const reader = rowsReader(dealColumns, dealRows(250));
		DataRegistry.install(document, reader);
		const host = mount(`<t-table data="deals" page-size="100" style="height: 320px"></t-table>`);
		const table = host.querySelector("t-table") as TTable;
		await ready(table);
		expect(reader.reads.map((q) => [q.offset, q.limit])).toEqual([[0, 100]]);
		expect(table.rows).toHaveLength(100);

		const scroll = scrollOf(table);
		scroll.scrollTop = scroll.scrollHeight;
		await until(() => reader.reads.length === 2);
		expect(reader.reads[1]).toMatchObject({ offset: 100, limit: 100 });
		await until(() => table.rows.length === 200);
		scroll.scrollTop = scroll.scrollHeight;
		await until(() => table.rows.length === 250);
		expect(reader.reads).toHaveLength(3);
		await wait(100);
		expect(reader.reads).toHaveLength(3);
		expect(table.shadowRoot?.querySelector("[part=foot]")?.textContent).toBe("250 of 250 rows");
		const rendered = table.shadowRoot?.querySelectorAll("[part=row]").length ?? 0;
		expect(rendered).toBeLessThan(40);
	});

	it("filters the rows with the search box", async () => {
		const reader = rowsReader(dealColumns, dealRows(250));
		DataRegistry.install(document, reader);
		const host = mount(
			`<t-table data="deals" search page-size="100" style="height: 320px"></t-table>`,
		);
		const table = host.querySelector("t-table") as TTable;
		await ready(table);
		const box = table.shadowRoot?.querySelector("input[type=search]") as HTMLInputElement;
		box.value = "d-0042";
		box.dispatchEvent(new Event("input"));
		await until(() => table.rows.length === 1);
		expect(table.rows[0]?.id).toBe("d-0042");
		expect(reader.reads.at(-1)?.offset).toBe(0);
		box.value = "nothing like this";
		box.dispatchEvent(new Event("input"));
		await until(() => table.rows.length === 0);
		expect(table.shadowRoot?.querySelector("[part=foot]")?.textContent).toBe("No match");
	});

	it("sorts by a column on a click of the header and sends select on a click of a row", async () => {
		const reader = rowsReader(dealColumns, dealRows(12));
		DataRegistry.install(document, reader);
		const host = mount(`<t-table data="deals"></t-table>`);
		const table = host.querySelector("t-table") as TTable;
		await ready(table);
		const head = [...(table.shadowRoot?.querySelectorAll("[role=columnheader] button") ?? [])];
		const button = head.find((b) => b.textContent === "amount") as HTMLElement;
		button.click();
		button.click();
		await until(() => reader.reads.at(-1)?.orderBy?.[0] === "-amount");
		await until(() => table.rows[0]?.amount === 120);
		const picked = once(table, "select");
		(table.shadowRoot as ShadowRoot).querySelector<HTMLElement>("[part=row]")?.click();
		await picked;
		expect(table.selected?.amount).toBe(120);
	});

	it("shows the empty state and the text of an error", async () => {
		DataRegistry.install(document, rowsReader(dealColumns, []));
		const host = mount(`<t-table data="deals"></t-table>`);
		const table = host.querySelector("t-table") as TTable;
		await ready(table, "empty");
		DataRegistry.install(document, {
			index: () => Promise.reject(new Error("x")),
			read: () => Promise.reject(new Error("No file deals")),
		});
		const host2 = mount(`<t-table data="deals"></t-table>`);
		const bad = host2.querySelector("t-table") as TTable;
		await ready(bad, "error");
		expect(bad.shadowRoot?.querySelector("[part=message]")?.textContent).toBe("No file deals");
	});

	const cols: Column[] = [
		{ name: "id", type: "string" },
		{ name: "shop", type: "string" },
		{ name: "cost", type: "float64" },
		{ name: "km", type: "int64" },
	];
	const visits: Row[] = [1, 2, 3].map((n) => ({
		id: `v${n}`,
		shop: `Shop ${n}`,
		cost: 216.6 * n,
		km: 45200,
	}));
	const table = async (html: string, width = 640) => {
		DataRegistry.install(document, rowsReader(cols, visits));
		const host = mount(html);
		host.style.width = `${width}px`;
		const el = host.querySelector("t-table") as TTable;
		await ready(el);
		return { host, el };
	};
	const all = (el: Element, sel: string) => [
		...(el.shadowRoot?.querySelectorAll<HTMLElement>(sel) ?? []),
	];
	const texts = (el: Element, sel: string) => all(el, sel).map((x) => x.textContent);
	const specs = (list: object[]) => `columns='${JSON.stringify(list)}'`;

	it("a JSON columns list gives labels and money and unit formats", async () => {
		const { el } = await table(
			`<t-table data="visits" ${specs([
				{ field: "shop", label: "Shop" },
				{ field: "cost", label: "Paid", format: "money:BRL" },
				{ field: "km", format: "number:km" },
			])}></t-table>`,
		);
		expect(texts(el, "[role=columnheader]")).toEqual(["Shop", "Paid", "km"]);
		expect(texts(el, "[part=row]:first-child [part=cell]")).toEqual([
			"Shop 1",
			new Intl.NumberFormat(undefined, { style: "currency", currency: "BRL" }).format(216.6),
			`${(45200).toLocaleString()} km`,
		]);
	});

	it("a comma columns list works as before", async () => {
		const { el } = await table(`<t-table data="visits" columns="shop, km"></t-table>`);
		expect(texts(el, "[role=columnheader]")).toEqual(["shop", "km"]);
		expect(texts(el, "[part=row]:first-child [part=cell]")).toEqual([
			"Shop 1",
			(45200).toLocaleString(),
		]);
	});

	it("with key, rows carry data-row; Arrow Down and Enter send open with the key", async () => {
		const { el } = await table(`<t-table data="visits" key="id" columns="shop,cost"></t-table>`);
		expect(all(el, "[part=row]").map((r) => r.dataset.row)).toEqual(["v1", "v2", "v3"]);
		expect(all(el, "[role=grid][aria-rowcount='4'] [role=gridcell]")).toHaveLength(6);
		expect(all(el, "[part=row][tabindex='0']").map((r) => r.dataset.row)).toEqual(["v1"]);
		all(el, "[part=row]")[0]?.focus();
		const opened: unknown[] = [];
		el.addEventListener("open", (e) => opened.push((e as CustomEvent).detail.key));
		await userEvent.keyboard("{ArrowDown}{Enter}");
		await userEvent.keyboard("{End} ");
		await userEvent.keyboard("{Home}{Enter}");
		expect(opened).toEqual(["v2", "v3", "v1"]);
		expect(el.shadowRoot?.activeElement?.getAttribute("data-row")).toBe("v1");
	});

	it("without key, rows have role row in role table and no tab stop", async () => {
		const { el } = await table(`<t-table data="visits"></t-table>`);
		expect(all(el, "[role=table] [role=row][part=row] [role=cell]")).toHaveLength(12);
		expect(all(el, "[part=row][tabindex], [part=row][data-row]")).toHaveLength(0);
	});

	it("layout auto shows cards at 390 px and a table at 1280 px; layout table keeps the table at 390 px", async () => {
		const { host, el } = await table(`<t-table data="visits" layout="auto"></t-table>`, 390);
		expect(all(el, "[part=row][data-card]")).toHaveLength(3);
		expect(all(el, "[part=row]")[0]?.getBoundingClientRect().height).toBeGreaterThanOrEqual(56);
		host.style.width = "1280px";
		await until(() => all(el, "[data-card]").length === 0);
		expect(all(el, "[role=columnheader]")).toHaveLength(4);
		const fixed = await table(`<t-table data="visits" layout="table"></t-table>`, 390);
		expect(all(fixed.el, "[data-card]")).toHaveLength(0);
		expect(all(fixed.el, "[role=columnheader]")).toHaveLength(4);
	});

	it("priority 3 columns hide below 1100 px of width", async () => {
		const { host, el } = await table(
			`<t-table data="visits" ${specs([
				{ field: "shop" },
				{ field: "cost", priority: 2 },
				{ field: "km", priority: 3 },
			])}></t-table>`,
			1000,
		);
		expect(texts(el, "[role=columnheader]")).toEqual(["shop", "cost"]);
		host.style.width = "1280px";
		await until(() => all(el, "[role=columnheader]").length === 3);
		host.style.width = "800px";
		await until(() => all(el, "[role=columnheader]").length === 1);
	});

	it("records: sort and term go to the server; the table reads one page", async () => {
		const server = RecordsServer.start([
			record("car", "rec_car", { name: "Blue Gol" }),
			...Array.from({ length: 40 }, (_, i) =>
				record("service", `rec_${i}`, {
					kind: ["Oil", "Tires", "Brakes"][i % 3],
					car: "rec_car",
					note: "gol",
				}),
			),
		]);
		try {
			const host = mount(
				`<t-table records="service" columns="kind,car,cost" sort="kind" term="gol" page-size="20"
					style="--t-table-height: 40px"></t-table>`,
			);
			const el = host.querySelector("t-table") as TTable;
			await ready(el);
			await wait(100);
			const reads = server.lists.filter((p) => !p.getAll("where").length);
			expect(reads).toHaveLength(1);
			expect(Object.fromEntries(reads[0] ?? [])).toMatchObject({
				sort: "kind",
				q: "gol",
				limit: "20",
			});
			expect(texts(el, "[role=columnheader]")).toEqual(["Kind ▴", "Car", "Cost"]);
			expect(texts(el, "[part=row]:first-child [part=cell]").slice(0, 2)).toEqual([
				"Brakes",
				"Blue Gol",
			]);
			expect(all(el, "[part=row]")[0]?.dataset.row).toBe("rec_2");
		} finally {
			server.stop();
		}
	});

	it("src: reads pages with offset and limit and shows total", async () => {
		const real = window.fetch;
		const asked: string[] = [];
		window.fetch = async (input) => {
			const url = new URL(String(input));
			asked.push(url.pathname + url.search);
			const from = Number(url.searchParams.get("offset"));
			const limit = Number(url.searchParams.get("limit"));
			const rows = dealRows(30).slice(from, from + limit);
			return new Response(JSON.stringify({ rows, total: 30 }));
		};
		try {
			const host = mount(`<t-table src="/rows" page-size="20"></t-table>`);
			const el = host.querySelector("t-table") as TTable;
			await ready(el);
			const scroll = scrollOf(el);
			scroll.scrollTop = scroll.scrollHeight;
			await until(() => el.rows.length === 30);
			expect(asked).toEqual(["/rows?offset=0&limit=20", "/rows?offset=20&limit=20"]);
			expect(el.shadowRoot?.querySelector("[part=foot]")?.textContent).toBe("30 of 30 rows");
		} finally {
			window.fetch = real;
		}
	});
});
