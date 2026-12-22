// A large record type, which t-table and t-chart read from the fast copy.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { TTable } from "../../src/elements/t-table";
import { installDefaults } from "../../src/runtime/theme";
import "../../src/index";
import fixture from "../fixtures/service.parquet?url";
import { cleanup, mount, ready, until } from "../helpers/page";
import { RecordsServer, record, TYPES } from "../helpers/recordsServer";

const BIG = TYPES.map((t) => (t.name === "service" ? { ...t, count: 30_000 } : t));
let server: RecordsServer;
let bytes: ArrayBuffer;
let ranges: string[];
let index: Record<string, unknown>;

beforeEach(async () => {
	installDefaults();
	bytes = await (await fetch(fixture)).arrayBuffer();
	ranges = [];
	const column = (name: string, type = "string") => ({ name, type });
	index = {
		v: 1,
		name: "service",
		version: 7,
		as_of: new Date(Date.now() - 3_600_000).toISOString(),
		rows: 40,
		schema: [
			...["id", "kind", "car", "car_title"].map((n) => column(n)),
			column("done_on", "date"),
			column("cost", "decimal(18,2)"),
			column("odometer_km", "int64"),
			column("note"),
			column("created_at", "timestamp"),
			column("updated_at", "timestamp"),
		],
		sort: "done_on",
		file: "service/7.parquet",
		bytes: bytes.byteLength,
		change_seq: 1,
		building: false,
	};
	server = RecordsServer.start(
		[record("service", "rec_api", { kind: "Oil", done_on: "2026-01-01" })],
		BIG,
	);
	server.route = (url, init) => {
		if (url.pathname.endsWith("_trebi/snapshots/service.json")) return Response.json(index);
		if (!url.pathname.endsWith("_trebi/snapshots/service/7.parquet")) return null;
		const range = new Headers(init?.headers).get("Range") ?? "";
		ranges.push(range);
		const [from, to] = range.replace("bytes=", "").split("-").map(Number);
		return new Response(bytes.slice(from, (to as number) + 1), { status: 206 });
	};
});
afterEach(() => {
	cleanup();
	server.stop();
});

async function table(attrs = ""): Promise<TTable> {
	const host = mount(
		`<t-table records="service" columns="kind,car,cost" ${attrs} style="height: 320px"></t-table>`,
	);
	const el = host.querySelector("t-table") as TTable;
	await ready(el);
	return el;
}

const foot = (el: TTable) => el.shadowRoot?.querySelector("[part=foot]")?.textContent;

describe("t-table of a large type", () => {
	it("reads the snapshot above 25,000 rows", async () => {
		const el = await table('sort="done_on" page-size="10"');
		expect(el.rows[0]).toEqual({
			id: "rec_00",
			title: "Oil",
			kind: "Oil",
			car: "rec_car",
			car_title: "Blue Gol",
			cost: 0,
		});
		expect(el.shadowRoot?.querySelector("[part=body]")?.textContent).toContain("Blue Gol");
		expect(ranges.length).toBeGreaterThan(0);
		expect(server.lists).toHaveLength(0);
	});

	it.each([
		["a field with empty values, backwards", 'sort="-done_on"', "rec_39", 40],
		["a search in the text fields", 'term="PUMP"', "rec_07", 1],
		["a filter", `where='{"kind":"Tires"}' sort="-cost"`, "rec_37", 13],
	])("answers %s", async (_name, attrs, first, count) => {
		const el = await table(attrs);
		expect(el.rows[0]?.id).toBe(first);
		expect(el.rows).toHaveLength(count);
	});

	it("reads the newest rows first, page by page", async () => {
		index.sort = "created_at";
		const el = await table('page-size="10"');
		await until(() => el.rows.length === 20);
		expect([0, 9, 10, 19].map((i) => el.rows[i]?.id)).toEqual([
			"rec_39",
			"rec_30",
			"rec_29",
			"rec_20",
		]);
		expect(foot(el)).toContain("of 40 rows");
	});

	it("shows the time of the data", async () => {
		expect(foot(await table())).toMatch(/^40 of 40 rows · Data as of \d/);
		index.as_of = new Date().toISOString();
		expect(foot(await table())).toBe("40 of 40 rows");
	});

	it("reads the records while there is no copy", async () => {
		index = { ...index, file: "", building: true };
		const el = await table();
		expect(el.rows.map((r) => r.id)).toEqual(["rec_api"]);
	});

	it("gives a chart its single rows", async () => {
		const spec = { mark: "point", x: { field: "odometer_km" }, y: { field: "cost" } };
		const host = mount(`<t-chart records="service" spec='${JSON.stringify(spec)}'></t-chart>`);
		const chart = host.querySelector("t-chart") as HTMLElement;
		const time = () => chart.shadowRoot?.querySelector("[part=time]")?.textContent;
		await until(() => chart.getAttribute("data-state") === "ready");
		expect(time()).toContain("Data as of");
		expect(server.lists).toHaveLength(0);
	});
});
