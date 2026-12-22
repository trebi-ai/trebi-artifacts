import type { DataSource } from "./store";
import type { Column, Row, RowSet, RowsQuery } from "./types";

/** The answer of a rows route, or the error envelope of the app. */
type Answer = {
	rows?: Row[];
	total?: number;
	columns?: Column[];
	error?: { message?: string };
};

/** A route of an app as a source of rows. The server sorts, searches, and pages. */
export class UrlSource extends EventTarget implements DataSource {
	readonly server = { sort: true, search: true } as const;
	readonly name: string;

	constructor(private readonly url: URL) {
		super();
		this.name = url.href;
	}

	async query(q: RowsQuery = {}): Promise<RowSet> {
		const url = new URL(this.url);
		const params = {
			offset: q.offset ?? 0,
			limit: q.limit,
			sort: q.orderBy?.join(","),
			q: q.search,
		};
		for (const [name, value] of Object.entries(params)) {
			if (value !== undefined && value !== "") url.searchParams.set(name, String(value));
		}
		const res = await fetch(url);
		const answer = (await res.json().catch(() => null)) as Answer | null;
		if (!res.ok || !Array.isArray(answer?.rows))
			throw new Error(answer?.error?.message ?? `No rows from the app (HTTP ${res.status})`);
		return {
			columns: answer.columns ?? [],
			rows: answer.rows,
			total: answer.total,
			version: 0,
			asOf: new Date().toISOString(),
		};
	}

	// A t-param does not filter a route.
	setFilter(): void {}
	filters(): [] {
		return [];
	}
}
