import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Ajv from "ajv/dist/2020";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import views from "../../examples/app/car-care.views.json";
import type {
	BoardView,
	CalendarView,
	ChartView,
	CustomView,
	FormView,
	GalleryView,
	ListView,
} from "../../src/app/compile";

const root = path.resolve(import.meta.dirname, "../..");
const read = (file: string) => JSON.parse(readFileSync(file, "utf8"));
const dir = mkdtempSync(path.join(tmpdir(), "catalog-"));

type Element = { tag: string; pack: string; example: Record<string, string>; schema: string };
type Property = { contentSchema?: object };
let elements: Element[];

beforeAll(() => {
	execFileSync(process.execPath, [path.join(root, "scripts/catalog.mjs"), dir]);
	elements = read(path.join(dir, "catalog.json")).elements;
});
afterAll(() => rmSync(dir, { recursive: true }));

function ajv() {
	const a = new Ajv({ strict: false, validateFormats: false });
	for (const f of readdirSync(path.join(dir, "schema")))
		a.addSchema(read(path.join(dir, "schema", f)), f);
	return a;
}

describe("catalog", () => {
	it("each element that app@1 defines has a schema and a catalog line", () => {
		const index = readFileSync(path.join(root, "src/app/index.ts"), "utf8");
		const tags = [...index.matchAll(/define\("(t-[a-z-]+)"/g)].map((m) => m[1]);
		expect(tags.length).toBeGreaterThan(10);
		const mine = elements.filter((e) => e.pack === "app@1").map((e) => e.tag);
		expect(mine.sort()).toEqual(tags.sort());
	});

	it("each catalog example passes its schema", () => {
		const a = ajv();
		for (const e of elements) {
			const file = path.basename(e.schema);
			const schema = read(path.join(dir, e.schema));
			const check = a.getSchema(file);
			expect(check?.(e.example), `${e.tag} ${a.errorsText(check?.errors)}`).toBe(true);
			// A JSON attribute is text. Each checker decodes it.
			for (const [name, value] of Object.entries(e.example)) {
				const inner = (schema.properties[name] as Property).contentSchema;
				if (!inner) continue;
				expect(a.validate(inner, JSON.parse(value)), `${e.tag} ${name}`).toBe(true);
			}
		}
	});

	it("views.schema.json accepts car-care.views.json and refuses a view with an unknown type", () => {
		const check = ajv().getSchema("views.schema.json");
		expect(check?.(views)).toBe(true);
		expect(check?.([{ name: "x", type: "map", record: "car" }])).toBe(false);
	});

	// `Required` makes tsc list each key of a view type here.
	it("views.schema.json has the keys of each view type", () => {
		const c = { name: "n", id: "n", icon: "car", record: "r" };
		const where = { a: 1 };
		const all = [
			{ ...c, type: "list", sort: "a", group: "a", columns: ["a"], where },
			{ ...c, type: "gallery", image: "a", sort: "a", where },
			{ ...c, type: "calendar", date: "a", end: "a", where },
			{ ...c, type: "board", column: "a", sort: "a", where },
			{
				...c,
				type: "chart",
				x: "a",
				y: "count()",
				series: "a",
				mark: "bar",
				kpis: [{ value: "count()" }],
				where,
			},
			{ ...c, type: "form", fields: ["a"] },
			{ ...c, type: "custom", element: "a-b", module: "a.js" },
		] satisfies [
			Required<ListView>,
			Required<GalleryView>,
			Required<CalendarView>,
			Required<BoardView>,
			Required<ChartView>,
			Required<FormView>,
			Required<CustomView>,
		];
		expect(ajv().getSchema("views.schema.json")?.(all)).toBe(true);
		const defs = read(path.join(dir, "schema/views.schema.json")).$defs;
		for (const view of all)
			expect(Object.keys(defs[view.type].properties).sort()).toEqual(Object.keys(view).sort());
	});
});
