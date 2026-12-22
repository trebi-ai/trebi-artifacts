// The fast copy that Trebi writes of a large record type: one sorted Parquet file. A lazy chunk.
import { bucketRows } from "../chart/time";
import { appBase, failure } from "../runtime/bridge";
import type { RecordTypeInfo } from "../runtime/protocol";
import { HyparquetReader } from "./hyparquet";
import { applyQuery, outputColumns } from "./query";
import { Schema } from "./schema";
import type { Column, Row, RowSet, RowsQuery } from "./types";

/** The file `_trebi/snapshots/<name>.json`. `file` is empty while the first copy is made. */
type CopyIndex = {
	version: number;
	as_of: string;
	rows: number;
	schema: Column[];
	sort: string;
	file: string;
	bytes: number;
};

/** The wait before the next look for the first copy. */
const WAIT = 2000;

export class RecordsCopy {
	readonly #base = new URL(`${appBase() ?? ""}_trebi/snapshots/`, document.baseURI);
	readonly #reader = new HyparquetReader(this.#base);
	/** Null: there is no copy to read. */
	#index: CopyIndex | null = null;
	/** The rows of the last query that read them all. */
	#last: { key: string; rows: Promise<Row[]> } | null = null;

	constructor(private readonly type: RecordTypeInfo) {}

	/** Null: there is no copy, so the records route answers. `columns` are those of the type. */
	async query(q: RowsQuery, columns: Column[]): Promise<RowSet | null> {
		// A later page reads the same copy as the first one.
		if (!q.offset) {
			// A page of rows does not wait for the first copy. A query of all rows does.
			this.#index = await this.#load(q.limit === undefined);
			this.#last = null;
		}
		const index = this.#index;
		if (!index) return null;
		const ds = this.type.name;
		this.#reader.put(ds, {
			v: 1,
			version: index.version,
			as_of: index.as_of,
			rows: index.rows,
			schema: index.schema,
			head: [],
			files: [
				{
					path: index.file.slice(ds.length + 1),
					rows: index.rows,
					bytes: index.bytes,
					sha256: "",
				},
			],
		});
		const schema = new Schema(index.schema);
		const grouped = !!q.aggregates?.length || !!q.groupBy?.length;
		const order = grouped ? [] : (q.orderBy ?? this.type.sort.split(",").filter(Boolean));
		const wanted = grouped
			? [...(q.groupBy ?? []), ...(q.aggregates ?? []).flatMap((a) => a.column ?? [])]
			: [
					"id",
					this.type.title,
					...(q.columns ?? columns.map((c) => c.name)).flatMap((c) => [c, `${c}_title`]),
				];
		const answer = (rows: Row[], total: number, out: Column[]): RowSet => ({
			columns: out,
			rows,
			total,
			version: index.version,
			asOf: index.as_of,
			copy: true,
		});

		// In the order of the file, a page reads only its own rows. The file has the empty
		// values last, so it reads backwards only for a field that always has a value.
		const desc = order[0] === `-${index.sort}`;
		const always =
			/^(created|updated)_at$/.test(index.sort) ||
			this.type.fields.some((f) => f.name === index.sort && f.required);
		const inOrder = order.length === 1 && (order[0] === index.sort || (desc && always));
		if (inOrder && !q.search && !Object.keys(q.where ?? {}).length) {
			const end = index.rows - (q.offset ?? 0);
			const limit = q.limit ?? index.rows;
			const offset = desc ? Math.max(0, end - limit) : (q.offset ?? 0);
			const count = desc ? Math.max(0, end - offset) : limit;
			const { rows } = await this.#reader.read(ds, {
				columns: [...new Set(wanted)].filter((c) => schema.has(c)),
				offset,
				limit: count,
			});
			if (desc) rows.reverse();
			return answer(this.#records(rows), index.rows, columns);
		}

		const texts = q.search
			? this.type.fields.filter((f) => f.type === "text" || f.type === "long_text")
			: [];
		const read = [
			...new Set([
				...wanted,
				...order.map((o) => o.replace(/^-/, "")),
				...texts.map((f) => f.name),
			]),
		].filter((c) => schema.has(c));
		const key = JSON.stringify([read, q.where, q.search, order]);
		if (this.#last?.key !== key) {
			const term = q.search?.toLowerCase();
			const rows = this.#reader.read(ds, { columns: read, where: q.where }).then((rs) => {
				const found = term
					? rs.rows.filter((r) =>
							texts.some((f) =>
								String(r[f.name] ?? "")
									.toLowerCase()
									.includes(term),
							),
						)
					: rs.rows;
				return applyQuery(this.#records(found), { orderBy: order }, schema).rows;
			});
			this.#last = { key, rows };
			rows.catch(() => {
				this.#last = null;
			});
		}
		const all = await this.#last.rows;
		if (!grouped) {
			const from = q.offset ?? 0;
			const page = all.slice(from, q.limit === undefined ? undefined : from + q.limit);
			return answer(page, all.length, columns);
		}
		const done = applyQuery(bucketRows(all, q.buckets), { ...q, where: undefined }, schema);
		return answer(done.rows, done.total, outputColumns(q, schema));
	}

	/** The values as the records route gives them. */
	#records(rows: Row[]): Row[] {
		const { fields, title } = this.type;
		for (const row of rows) {
			for (const f of fields) {
				const v = row[f.name];
				if (typeof v !== "string") continue;
				if (f.type === "money" || f.type === "number") row[f.name] = Number(v);
				// A list of tags is JSON text in the file.
				else if (f.type === "tags") row[f.name] = JSON.parse(v);
			}
			if (row.id !== undefined) row.title = row[title] ?? row.id;
		}
		return rows;
	}

	async #load(wait: boolean): Promise<CopyIndex | null> {
		const url = new URL(`${this.type.name}.json`, this.#base).href;
		for (;;) {
			const res = await fetch(url);
			// A small type, a type with the copy off, or one that is too large.
			if (res.status === 404) return null;
			const body = await res.json().catch(() => null);
			if (!res.ok || !body) throw new Error(failure(res.status, body).message);
			if (body.file) return body as CopyIndex;
			if (!wait) return null;
			await new Promise((done) => setTimeout(done, WAIT));
		}
	}
}
