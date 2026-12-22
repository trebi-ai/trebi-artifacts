import { describe, expect, it } from "vitest";
import views from "../../examples/app/car-care.views.json";
import data from "../../examples/app/records.json";
import {
	type ChartView,
	chartSpecOf,
	elementOf,
	type View,
	ViewError,
} from "../../src/app/compile";
import { validateChartSpec } from "../../src/chart/spec";
import type { RecordTypeInfo } from "../../src/runtime/protocol";

const typeOf = (name: string) => (data.types as RecordTypeInfo[]).find((t) => t.name === name);
const service = typeOf("service") as RecordTypeInfo;
const of = (view: View) => elementOf(view, typeOf((view as { record: string }).record));
const spend = (views as View[]).find((v) => v.type === "chart") as ChartView;

describe("elementOf", () => {
	it("each view type gives its element and attributes", () => {
		const base = { name: "All", record: "service" };
		expect(of({ ...base, type: "list", sort: "-done_on" })).toEqual({
			tag: "t-list",
			attrs: {
				records: "service",
				sort: "-done_on",
				"meta-fields": '["car","done_on","status"]',
				"value-field": "cost",
				href: "#/all/{id}",
			},
		});
		expect(of({ name: "Cars", type: "gallery", record: "car", image: "photo" })).toMatchObject({
			tag: "t-cards",
			attrs: { records: "car", "image-field": "photo", "subtitle-field": "plate" },
		});
		expect(of({ ...base, type: "calendar", date: "done_on" })).toMatchObject({
			tag: "t-calendar",
			attrs: { "date-field": "done_on", "subtitle-field": "cost", href: "#/all/{id}" },
		});
		expect(of({ ...base, type: "board", column: "status", where: { car: "car_1" } })).toMatchObject(
			{
				tag: "t-board",
				attrs: { "column-field": "status", where: '{"car":"car_1"}' },
			},
		);
		expect(of({ ...spend }).tag).toBe("t-chart");
		expect(of({ ...base, type: "form", fields: ["car"] })).toEqual({
			tag: "t-record-form",
			attrs: { records: "service", fields: '["car"]' },
		});
		expect(of({ name: "Map", type: "custom", element: "car-map", module: "map.js" })).toEqual({
			tag: "car-map",
			attrs: {},
		});
	});

	it("a list view with columns gives t-table with layout auto", () => {
		const view: View = {
			name: "All",
			type: "list",
			record: "service",
			columns: ["kind", { field: "cost" }],
		};
		expect(of(view)).toEqual({
			tag: "t-table",
			attrs: { records: "service", columns: '[{"field":"kind"},{"field":"cost"}]', layout: "auto" },
		});
	});
});

describe("chartSpecOf", () => {
	it("the car care Spend view gives a bar spec that passes the trebi-chart/1 validator", () => {
		const spec = chartSpecOf({ ...spend, mark: "bar", series: "status" }, service);
		expect(validateChartSpec(spec)).toMatchObject({ ok: true });
		expect(spec).toMatchObject({
			x: { field: "done_on", timeUnit: "month" },
			y: { field: "cost", aggregate: "sum", format: "money:BRL" },
			color: { field: "status" },
		});
	});

	it("a date x gives a line, and count() counts the records", () => {
		const spec = chartSpecOf({ ...spend, y: "count()" }, service);
		expect(spec).toMatchObject({ mark: "line", y: { field: "id", aggregate: "count" } });
		expect(validateChartSpec(spec)).toMatchObject({ ok: true });
	});

	it.each([
		["y", { y: "sum(note)" }],
		["y", { y: "sum(nothing)" }],
		["y", { y: "median(cost)" }],
		["x", { x: "kind:month" }],
		["series", { series: "nothing" }],
	])("a chart with a bad %s gives ViewError: %j", (path, bad) => {
		const run = () => chartSpecOf({ ...spend, ...bad }, service);
		expect(run).toThrow(ViewError);
		expect(run).toThrow(expect.objectContaining({ path }));
	});
});
