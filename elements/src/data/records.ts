// The records of an app page for the elements: one live connection for each page, and each
// record type as a source of rows. A lazy chunk.
import { bucketRows } from "../chart/time";
import { BridgeError } from "../runtime/bridge";
import type { LiveFrame, RecordFieldInfo, RecordItem, RecordTypeInfo } from "../runtime/protocol";
import type { LiveHandle, RecordFilter, RecordQuery, RecordsClient } from "../runtime/records";
import type { Trebi } from "../runtime/trebi";
import type { RecordsCopy } from "./copy";
import { TooManyRecords } from "./errors";
import { aggName } from "./expr";
import { andWhere, applyQuery, outputColumns } from "./query";
import { Schema } from "./schema";
import type { DataSource } from "./store";
import type { Aggregate, Column, Row, RowSet, RowsQuery, Where } from "./types";

export { fileValue } from "../app/files";
export { fieldLabel, fieldText } from "../app/format";

export type RecordRow = Row & { id: string; revision: number; title: string };

/** A record as a row. A tags value stays a list. */
export function rowOf(item: RecordItem): RecordRow {
	const { id, revision, title, created_at, updated_at } = item;
	return { ...(item.fields as Row), id, revision, title, created_at, updated_at };
}

/** The detail of a `change` event of the hub. A reload has no type: read all again. */
export type RecordChange = {
	type: string;
	action: "added" | "changed" | "removed" | "reload";
	id?: string;
};

type Runtime = Pick<Trebi, "records" | "recordTypes" | "live">;

/** The limits of the records API. */
const PAGE = 500;
const GROUPS = 1000;
/** A query with no limit stops at this count of rows. */
const MAX_ROWS = 10_000;
/** The ids of one request for titles. It keeps the address short. */
const TITLES = 100;
/** A larger type has a fast copy. */
const LARGE = 25_000;

/** A field error names the field alone, without the `fields.` of the route. */
function plain(err: unknown): never {
	const fields = err instanceof BridgeError ? err.details?.fields : undefined;
	if (!Array.isArray(fields)) throw err;
	const e = err as BridgeError;
	throw new BridgeError(e.code, e.message, {
		...e.details,
		fields: (fields as { field: string; message: string }[]).map((f) => ({
			...f,
			field: f.field.replace(/^fields\./, ""),
		})),
	});
}

const hubs = new WeakMap<object, RecordsHub>();

/** The records of one page. It sends `change` with a RecordChange. */
export class RecordsHub extends EventTarget {
	#types: Promise<RecordTypeInfo[]> | null = null;
	#version: number | undefined;
	#live: LiveHandle | null | undefined;

	constructor(
		private readonly doc: Document,
		private readonly runtime: Runtime,
	) {
		super();
	}

	/** The hub of a document. */
	static of(doc: Document): RecordsHub {
		const runtime = doc.defaultView?.trebi;
		if (!runtime) throw new Error("Records need an app page");
		let hub = hubs.get(runtime);
		if (!hub) {
			hub = new RecordsHub(doc, runtime);
			hubs.set(runtime, hub);
		}
		return hub;
	}

	types(): Promise<RecordTypeInfo[]> {
		if (!this.#types) {
			const read = this.runtime.recordTypes().then((r) => {
				this.#version = r.app_version;
				return r.types;
			});
			read.catch(() => {
				this.#types = null;
			});
			this.#types = read;
		}
		return this.#types;
	}

	async type(name: string): Promise<RecordTypeInfo> {
		const type = (await this.types()).find((t) => t.name === name);
		if (!type) throw new BridgeError("not_found", `There is no record type ${name}`);
		return type;
	}

	/** The client of a type. A write through it sends `change` at once. */
	client(type: string): RecordsClient {
		const c = this.runtime.records(type);
		if (!c) throw new Error("Records need an app page");
		const wrote = <T extends { id: string }>(action: RecordChange["action"], out: T): T => {
			this.#send({ type, action, id: out.id });
			return out;
		};
		return {
			...c,
			add: async (fields, opts) => wrote("added", await c.add(fields, opts).catch(plain)),
			change: async (id, fields, opts) =>
				wrote("changed", await c.change(id, fields, opts).catch(plain)),
			remove: async (id, opts) => wrote("removed", await c.remove(id, opts)),
		};
	}

	/** The titles of records by id. An id with no record is absent. */
	async titles(type: string, ids: string[]): Promise<Map<string, string>> {
		const client = this.client(type);
		const out = new Map<string, string>();
		for (let i = 0; i < ids.length; i += TITLES) {
			const page = await client.list({
				where: [{ field: "id", op: "in", value: ids.slice(i, i + TITLES) }],
				limit: TITLES,
			});
			for (const item of page.items) out.set(item.id, item.title);
		}
		return out;
	}

	/** The rows with the title of its record in place of each link of these fields. */
	async named(type: string, rs: RowSet, fields: string[]): Promise<RowSet> {
		const links = (await this.type(type)).fields.filter(
			(f) => f.type === "link" && f.to && fields.includes(f.name),
		);
		let rows = rs.rows;
		for (const { name, to } of links) {
			const ids = [...new Set(rows.flatMap((r) => (r[name] ? [String(r[name])] : [])))];
			const found = await this.titles(to as string, ids);
			// Two records with one title stay two values.
			const names = new Map<string, string>();
			const seen = new Map<string, number>();
			for (const id of ids) {
				const title = found.get(id) ?? id;
				const n = (seen.get(title) ?? 0) + 1;
				seen.set(title, n);
				names.set(id, n > 1 ? `${title} (${n})` : title);
			}
			rows = rows.map((r) => (r[name] ? { ...r, [name]: names.get(String(r[name])) ?? null } : r));
		}
		return { ...rs, rows };
	}

	// The first listener opens the live connection of the page.
	override addEventListener(
		name: string,
		fn: EventListenerOrEventListenerObject | null,
		options?: boolean | AddEventListenerOptions,
	): void {
		super.addEventListener(name, fn, options);
		if (name === "change") this.#listen();
	}

	#listen(): void {
		if (this.#live !== undefined) return;
		this.#live = this.runtime.live({
			onHello: (f) => this.#hello(f),
			onChange: (f) =>
				this.#send({ type: f.record ?? "", action: f.action ?? "changed", id: f.id }),
			onResync: () => this.#reload(),
		});
		if (!this.#live) return;
		let hidden = this.doc.hidden;
		this.doc.addEventListener("visibilitychange", () => {
			if (hidden && !this.doc.hidden) this.#reload();
			hidden = this.doc.hidden;
		});
	}

	// A new version of the app can have other types.
	#hello(f: LiveFrame): void {
		if (this.#version === undefined || f.app_version === this.#version) return;
		this.#version = f.app_version;
		this.#types = null;
		this.#reload();
	}

	#reload(): void {
		this.#send({ type: "", action: "reload" });
	}

	#send(detail: RecordChange): void {
		this.dispatchEvent(new CustomEvent<RecordChange>("change", { detail }));
	}
}

const COLUMN_TYPES: Record<string, string> = {
	number: "float64",
	money: "float64",
	duration: "int64",
	yes_no: "bool",
	date: "date",
	datetime: "timestamp",
};

const columnOf = (f: RecordFieldInfo): Column => ({
	name: f.name,
	type: COLUMN_TYPES[f.type] ?? "string",
});

/** The filters of the list route. Null: no record can match. */
function filtersOf(where: Where): RecordFilter[] | null {
	const out: RecordFilter[] = [];
	for (const [field, c] of Object.entries(where)) {
		if (Array.isArray(c)) {
			if (c.length === 0) return null;
			out.push({ field, op: "in", value: c.map(String) });
		} else if (c === null) out.push({ field, op: "empty", value: true });
		else if (typeof c === "object") {
			if (c.gte !== undefined && c.gte !== null) out.push({ field, op: "gte", value: c.gte });
			if (c.lt !== undefined && c.lt !== null) out.push({ field, op: "lt", value: c.lt });
		} else out.push({ field, op: "eq", value: c });
	}
	return out;
}

const measureOf = (a: Aggregate) => (a.column ? `${a.fn}(${a.column})` : a.fn);

/** The route counts records only, and it has no distinct. */
const onRoute = (q: RowsQuery) =>
	(q.groupBy?.length ?? 0) <= 2 &&
	(q.aggregates?.length ?? 0) <= 5 &&
	(q.aggregates ?? []).every((a) =>
		a.fn === "count" ? !a.column : a.fn !== "distinct" && !!a.column,
	);

type Kept = { given: number; cursor?: string; total?: number };

const stores = new WeakMap<RecordsHub, Map<string, RecordsStore>>();

/** The records of one type as a source of rows. */
export class RecordsStore extends EventTarget implements DataSource {
	readonly server = { sort: true, search: true } as const;
	/** Where each list query stopped. */
	readonly #kept = new Map<string, Kept>();
	#copy: Promise<RecordsCopy> | null = null;

	constructor(
		private readonly hub: RecordsHub,
		readonly name: string,
		private readonly where?: Where,
	) {
		super();
		hub.addEventListener("change", (e) => {
			const { type, action } = (e as CustomEvent<RecordChange>).detail;
			if (action !== "reload" && type !== name) return;
			this.#kept.clear();
			this.#copy = null;
			this.dispatchEvent(new Event("change"));
		});
	}

	/** One store for each document, type, and `where`. */
	static of(el: { ownerDocument: Document }, type: string, where?: Where): RecordsStore {
		const hub = RecordsHub.of(el.ownerDocument);
		let mine = stores.get(hub);
		if (!mine) {
			mine = new Map();
			stores.set(hub, mine);
		}
		const key = JSON.stringify([type, where]);
		let store = mine.get(key);
		if (!store) {
			store = new RecordsStore(hub, type, where);
			mine.set(key, store);
		}
		return store;
	}

	async query(q: RowsQuery = {}): Promise<RowSet> {
		const type = await this.hub.type(this.name);
		const columns = type.fields.map(columnOf);
		const schema = new Schema([
			...columns,
			{ name: "created_at", type: "timestamp" },
			{ name: "updated_at", type: "timestamp" },
		]);
		const both = andWhere(this.where, q.where);
		const where = filtersOf(both);
		const base: RecordQuery = { where: where ?? [], q: q.search };
		const done = (rows: Row[], total: number | undefined, out: Column[]): RowSet => ({
			columns: out,
			rows,
			total,
			version: 0,
			asOf: new Date().toISOString(),
		});

		const grouped = !!q.aggregates?.length || !!q.groupBy?.length;
		// The route buckets in its own time zone, so only a plain date goes to it.
		const singles =
			!grouped ||
			!onRoute(q) ||
			Object.keys(q.buckets ?? {}).some(
				(f) => !type.fields.some((c) => c.name === f && c.type === "date"),
			);
		if (q.copy && singles && where && type.count > LARGE) {
			this.#copy ??= import("./copy").then((m) => new m.RecordsCopy(type));
			const copy = await (await this.#copy).query({ ...q, where: both }, columns);
			if (copy) return copy;
		}

		if (!grouped) {
			if (!where) return done([], 0, columns);
			const sort = q.orderBy?.slice(0, 3);
			const { rows, total } = await this.#list({ ...base, sort }, q.offset ?? 0, q.limit);
			return done(rows, total, columns);
		}
		const out = outputColumns(q, schema);
		if (!where || singles) {
			const read = where ? await this.#list(base, 0) : { rows: [], more: false };
			if (read.more) throw new TooManyRecords();
			const all = bucketRows(read.rows, q.buckets);
			const r = applyQuery(all, { ...q, where: undefined }, schema);
			return done(r.rows, r.total, out);
		}
		const measures = q.aggregates ?? [];
		const answer = await this.hub.client(this.name).aggregate({
			...base,
			group: q.groupBy?.map((f) => (q.buckets?.[f] ? `${f}:${q.buckets[f]}` : f)),
			measure: measures.length ? measures.map(measureOf) : ["count"],
			limit: GROUPS,
		});
		if (answer.truncated) throw new TooManyRecords();
		const groups = answer.groups.map(
			(g) =>
				Object.fromEntries([
					...(q.groupBy ?? []).map((name) => [name, g.key[name] ?? null]),
					...measures.map((a) => [aggName(a), g.values[measureOf(a)] ?? null]),
				]) as Row,
		);
		const page = { orderBy: q.orderBy, limit: q.limit, offset: q.offset };
		const r = applyQuery(groups, page, new Schema(out));
		return done(r.rows, r.total, out);
	}

	// The route has a cursor and no offset. An offset where the last read of this query stopped
	// goes on from there. Each other offset reads from the start.
	async #list(
		query: RecordQuery,
		offset: number,
		limit = MAX_ROWS,
	): Promise<{ rows: RecordRow[]; total?: number; more: boolean }> {
		const key = JSON.stringify(query);
		const last = this.#kept.get(key);
		const resume = offset > 0 && last?.given === offset ? last : null;
		const client = this.hub.client(this.name);
		const rows: RecordRow[] = [];
		let cursor = resume?.cursor;
		let total = resume?.total;
		let skip = resume ? 0 : offset;
		if (!resume || cursor) {
			do {
				const page = await client.list({
					...query,
					limit: Math.min(PAGE, skip + limit - rows.length),
					cursor,
					count: !cursor,
				});
				total ??= page.total;
				rows.push(...page.items.slice(skip).map(rowOf));
				skip = Math.max(0, skip - page.items.length);
				cursor = page.next_cursor;
			} while (cursor && rows.length < limit);
		}
		this.#kept.set(key, { given: offset + rows.length, cursor, total });
		return { rows, total, more: !!cursor };
	}

	// A t-param does not filter records.
	setFilter(): void {}
	filters(): [] {
		return [];
	}
}
