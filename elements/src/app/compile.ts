// Maps a view of an app description to its element. No DOM.
import type { ChartSpec, TimeUnit } from "../chart/spec";
import type { Where } from "../data/types";
import type { RecordFieldInfo, RecordTypeInfo } from "../runtime/protocol";
import { fieldLabel } from "./format";

type Common = { name: string; id?: string; icon?: string };
type Filtered = Common & { record: string; where?: Where };
export type ColumnSpec = {
	field: string;
	label?: string;
	format?: string;
	priority?: 1 | 2 | 3;
	align?: "start" | "center" | "end";
};
export type Kpi = {
	value: string;
	label?: string;
	"value-of"?: "newest" | "total";
	trend?: string;
	format?: string;
	unit?: string;
	where?: Where;
};
export type ListView = Filtered & {
	type: "list";
	sort?: string;
	group?: string;
	columns?: (string | ColumnSpec)[];
};
export type GalleryView = Filtered & { type: "gallery"; image?: string; sort?: string };
export type CalendarView = Filtered & { type: "calendar"; date: string; end?: string };
export type BoardView = Filtered & { type: "board"; column: string; sort?: string };
export type ChartView = Filtered & {
	type: "chart";
	x: string;
	y: string;
	series?: string;
	mark?: "bar" | "line" | "area" | "point";
	kpis?: Kpi[];
};
export type FormView = Common & {
	type: "form";
	record: string;
	fields?: (string | { name: string; label?: string; hint?: string })[];
};
export type CustomView = Common & {
	type: "custom";
	element: string;
	module: string;
	record?: string;
};
export type View =
	| ListView
	| GalleryView
	| CalendarView
	| BoardView
	| ChartView
	| FormView
	| CustomView;

/** A view names what its record type does not have. */
export class ViewError extends Error {
	constructor(
		readonly path: string,
		message: string,
	) {
		super(message);
		this.name = "ViewError";
	}
}

export const viewId = (view: View): string =>
	view.id ?? view.name.trim().toLowerCase().replace(/\s+/g, "-");

const AGGREGATES = { count: "count", sum: "sum", avg: "mean", min: "min", max: "max" } as const;
const TIME_UNITS = ["day", "week", "month", "year"];
const DATES = ["date", "datetime"];
const NUMBERS = ["number", "money", "duration"];
/** Too long or not text: no list shows them. */
const HIDDEN = ["long_text", "image", "file"];

function fieldOf(type: RecordTypeInfo, name: string, path: string, kinds?: string[]) {
	const field = type.fields.find((f) => f.name === name);
	if (!field) throw new ViewError(path, `${type.name} has no field ${name}`);
	if (kinds && !kinds.includes(field.type))
		throw new ViewError(path, `${name} must be a ${kinds.join(" or ")} field`);
	return field;
}

/** The fields that tell one record from the next, besides its title. */
function summary(type: RecordTypeInfo, skip: (string | undefined)[]) {
	const rest = type.fields.filter(
		(f) => f.name !== type.title && !skip.includes(f.name) && !HIDDEN.includes(f.type),
	);
	const value = rest.find((f) => f.type === "money");
	return { value: value?.name, other: rest.filter((f) => f !== value).map((f) => f.name) };
}

/** An attribute map with no empty values. An object or a list becomes JSON. */
function attrsOf(values: Record<string, unknown>): Record<string, string> {
	const out: Record<string, string> = {};
	for (const [name, v] of Object.entries(values))
		if (v !== undefined && v !== "") out[name] = typeof v === "string" ? v : JSON.stringify(v);
	return out;
}

export function elementOf(
	view: View,
	type: RecordTypeInfo | undefined,
): { tag: string; attrs: Record<string, string> } {
	if (view.type === "custom") return { tag: view.element, attrs: {} };
	if (!type) throw new ViewError("record", `There is no record type ${view.record}`);
	const href = `#/${encodeURIComponent(viewId(view))}/{id}`;
	const of = (tag: string, attrs: Record<string, unknown>) => ({
		tag,
		attrs: attrsOf({ records: view.record, ...attrs }),
	});
	switch (view.type) {
		case "list": {
			const { sort, where } = view;
			if (view.columns) {
				const columns = view.columns.map((c) => (typeof c === "string" ? { field: c } : c));
				for (const c of columns)
					if (c.field !== "created_at" && c.field !== "updated_at")
						fieldOf(type, c.field, "columns");
				return of("t-table", { columns, sort, where, layout: "auto" });
			}
			if (view.group) fieldOf(type, view.group, "group");
			const { value, other } = summary(type, [view.group]);
			const meta = other.slice(0, 3);
			return of("t-list", {
				sort,
				where,
				group: view.group,
				"meta-fields": meta.length ? meta : undefined,
				"value-field": value,
				href,
			});
		}
		case "gallery": {
			if (view.image) fieldOf(type, view.image, "image", ["image"]);
			const { value, other } = summary(type, []);
			return of("t-cards", {
				"image-field": view.image,
				"subtitle-field": other[0],
				"value-field": value,
				sort: view.sort,
				where: view.where,
				href,
			});
		}
		case "calendar": {
			fieldOf(type, view.date, "date", DATES);
			if (view.end) fieldOf(type, view.end, "end", DATES);
			const { value, other } = summary(type, [view.date, view.end]);
			return of("t-calendar", {
				"date-field": view.date,
				"end-field": view.end,
				"subtitle-field": value ?? other[0],
				where: view.where,
				href,
			});
		}
		case "board": {
			fieldOf(type, view.column, "column", ["choice"]);
			const { value, other } = summary(type, [view.column]);
			return of("t-board", {
				"column-field": view.column,
				"subtitle-field": other[0] ?? value,
				sort: view.sort,
				where: view.where,
				href,
			});
		}
		case "chart":
			return of("t-chart", { spec: chartSpecOf(view, type), where: view.where });
		case "form":
			for (const f of view.fields ?? [])
				fieldOf(type, typeof f === "string" ? f : f.name, "fields");
			return of("t-record-form", { fields: view.fields });
	}
}

const moneyFormat = (f: RecordFieldInfo) =>
	f.type === "money" ? { format: `money:${f.currency ?? "USD"}` } : {};

export function chartSpecOf(view: ChartView, type: RecordTypeInfo): ChartSpec {
	const [xName = "", unit] = view.x.split(":");
	const x = fieldOf(type, xName, "x", unit ? DATES : undefined);
	if (unit && !TIME_UNITS.includes(unit))
		throw new ViewError("x", `The unit of x is one of ${TIME_UNITS.join(", ")}`);
	const m = /^(count|sum|avg|min|max)(?:\((\w*)\))?$/.exec(view.y);
	const fn = m?.[1] as keyof typeof AGGREGATES | undefined;
	if (!fn || (fn !== "count" && !m?.[2]))
		throw new ViewError("y", "y is count(), or sum, avg, min, or max of a field");
	const y = fn === "count" ? null : fieldOf(type, m?.[2] as string, "y", NUMBERS);
	const series = view.series ? fieldOf(type, view.series, "series") : null;
	const date = DATES.includes(x.type);
	return {
		mark: view.mark ?? (date ? "line" : "bar"),
		x: {
			field: x.name,
			title: fieldLabel(x),
			...(date && { type: "temporal" }),
			...(unit && { timeUnit: unit as TimeUnit }),
		},
		// Each record has an id, so a count reads it.
		y: y
			? { field: y.name, aggregate: AGGREGATES[fn], title: fieldLabel(y), ...moneyFormat(y) }
			: { field: "id", aggregate: "count", title: "Count" },
		...(series && { color: { field: series.name, title: fieldLabel(series) } }),
	};
}
