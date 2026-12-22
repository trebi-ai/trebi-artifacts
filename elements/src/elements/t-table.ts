import { formatValue } from "../chart/format";
import type { DataSource } from "../data/store";
import type { Column, Row, RowSet, RowsQuery } from "../data/types";
import { UrlSource } from "../data/url";
import type { RecordFieldInfo } from "../runtime/protocol";
import { dataTime, loadRecords, TElement } from "./base";

const ROW_HEIGHT = 32;
const CARD_HEIGHT = 64;
const CARDS_BELOW = 600;
// A column with this priority hides below this own width.
const HIDE_BELOW: Record<number, number> = { 2: 900, 3: 1100 };
// The limit of the records API.
const SERVER_PAGE = 500;
const DEFAULT_PAGE = 100;
const MAX_ROWS = 100_000;
const OVERSCAN = 6;
const NEAR_END = 12;

const STYLE = `
:host { display: block; }
[part="toolbar"] { display: flex; gap: 8px; padding-bottom: 8px; }
[part="toolbar"] input { flex: 1; max-width: 280px; }
[part="scroll"] { position: relative; overflow: auto; height: var(--t-table-height, 360px); border: 1px solid var(--t-border); border-radius: var(--t-radius, 8px); background: var(--t-panel); }
[part="row"], [part="head"] { display: grid; align-items: center; height: ${ROW_HEIGHT}px; box-sizing: border-box; padding: 0 12px; gap: 12px; white-space: nowrap; }
[part="head"] { position: sticky; top: 0; z-index: 1; background: var(--t-muted); color: var(--t-muted-foreground); font-size: 12px; font-weight: 600; border-bottom: 1px solid var(--t-border); }
[part="head"] button { all: unset; cursor: pointer; display: block; width: 100%; overflow: hidden; text-overflow: ellipsis; }
[part="head"] button:focus-visible { outline: 2px solid var(--t-primary); }
[part="body"] { position: relative; }
[part="row"] { position: absolute; scroll-margin-top: ${ROW_HEIGHT}px; left: 0; right: 0; border-bottom: 1px solid var(--t-border-soft); cursor: default; }
[part="row"][aria-selected="true"] { background: var(--t-accent-soft); }
[part="row"]:hover { background: var(--t-accent); }
[part="cell"] { overflow: hidden; text-overflow: ellipsis; }
[part="cell"] img, [data-card] [data-card-part] img { display: inline-block; height: 20px; width: 28px; object-fit: cover; vertical-align: middle; border-radius: 4px; }
[part="cell"] a, [data-card] [data-card-part] a { color: var(--t-primary); }
[part="cell"][data-align="end"] { text-align: right; font-variant-numeric: tabular-nums; }
[part="cell"][data-align="center"] { text-align: center; }
[part="head"] [data-align="end"] { text-align: right; }
[part="head"] [data-align="center"] { text-align: center; }
[part="row"]:focus-visible { outline: 2px solid var(--t-primary); outline-offset: -2px; }
[part="row"][data-card] { grid-template-columns: minmax(0, 1fr) auto; align-content: center; row-gap: 2px; height: ${CARD_HEIGHT}px; cursor: pointer; }
[data-card] [data-card-part] { line-height: 20px; }
[data-card] [data-card-part="title"] { grid-area: 1 / 1; font-weight: 500; }
[data-card] [data-card-part="value"] { grid-area: 1 / 2 / 3 / 3; font-variant-numeric: tabular-nums; }
[data-card] [data-card-part="facts"] { grid-area: 2 / 1; display: flex; gap: 12px; overflow: hidden; font-size: 13px; color: var(--t-muted-foreground); }
[part="foot"] { padding-top: 6px; font-size: 12px; color: var(--t-muted-foreground); }
`;

const isNumber = (t: string) => /^(int64|float64|decimal)/.test(t);

function cellText(v: Row[string], col: Column): string {
	if (v === null) return "";
	if (col.type === "bool") return v ? "Yes" : "No";
	if (col.type === "date") return formatValue(v, "date");
	if (col.type === "timestamp") return formatValue(v, "datetime");
	if (isNumber(col.type)) {
		const scale = Number(/,\s*(\d+)\)/.exec(col.type)?.[1] ?? 0);
		const n = Number(v);
		return Number.isFinite(n)
			? n.toLocaleString(undefined, {
					minimumFractionDigits: scale,
					maximumFractionDigits: Math.max(scale, 2),
				})
			: String(v);
	}
	return String(v);
}

/** One entry of the columns attribute. */
type ColumnSpec = {
	field: string;
	label?: string;
	format?: string;
	priority?: number;
	align?: "start" | "center" | "end";
};

/** A column as the table draws it. */
type View = {
	name: string;
	label: string;
	numeric: boolean;
	money: boolean;
	bool: boolean;
	priority?: number;
	align?: string;
	text: (row: Row) => string;
	/** The picture or the link of an image or file field. */
	node?: (row: Row) => HTMLElement | null;
};

/** The columns attribute: a comma list, or a JSON list when it starts with "[". */
function columnSpecs(attr: string | null): ColumnSpec[] | null {
	const text = attr?.trim();
	if (!text) return null;
	if (text.startsWith("[")) return JSON.parse(text) as ColumnSpec[];
	return text
		.split(",")
		.map((c) => ({ field: c.trim() }))
		.filter((c) => c.field);
}

function formatText(v: Row[string], format: string): string {
	if (v === null || v === undefined || v === "") return "";
	const [kind = "", arg] = format.split(":");
	if (kind === "text") return String(v);
	if (kind === "bool") return v === true || v === "true" ? "Yes" : "No";
	if (kind === "date" || kind === "datetime") return formatValue(v, kind);
	const n = Number(v);
	if (!Number.isFinite(n)) return String(v);
	// formatValue shortens large money, and a table shows each amount in full.
	if (kind === "money")
		return new Intl.NumberFormat(undefined, { style: "currency", currency: arg || "USD" }).format(
			n,
		);
	const out = formatValue(n, kind);
	return kind === "number" && arg ? `${out} ${arg}` : out;
}

/**
 * A table of a dataset, a query, the records of a type, or a route of an app, with rows that
 * scroll without limit. It reads a page of rows at a time and the next one when the scroll
 * comes near the end.
 * Attributes: data, records, where, src, columns, page-size (100), search, term,
 * sort ("col" or "-col"), key, layout ("table", "cards", "auto").
 * The property `selected` is the row that the person picked. The event `select` has it.
 * With a key column (`id` for records), a click, Enter, or Space also sends `open`.
 */
export class TTable extends TElement {
	static observedAttributes = [
		"data",
		"records",
		"where",
		"src",
		"columns",
		"page-size",
		"search",
		"term",
		"sort",
		"key",
		"layout",
	];

	#rows: Row[] = [];
	#columns: View[] = [];
	#total: number | null = null;
	#complete = false;
	#loading = false;
	#sort: string | null = null;
	#term = "";
	#source: DataSource | null = null;
	#shown: Row[] = [];
	#selected: Row | null = null;
	/** The key of the row that has the tab stop. */
	#active: string | null = null;
	/** The layout and the columns that the last paint used. */
	#drawn = "";
	/** The time of the rows of a fast copy. */
	#dataTime = "";
	#titles = new Map<string, string>();
	#resize = new ResizeObserver(() => {
		if (this.getAttribute("data-state") !== "ready" || this.#layout() === this.#drawn) return;
		this.#header();
		this.#paint();
	});
	#head!: HTMLElement;
	#scroll!: HTMLElement;
	#body!: HTMLElement;
	#foot!: HTMLElement;
	#search!: HTMLInputElement;
	#raf = 0;

	constructor() {
		super(STYLE);
		const bar = document.createElement("div");
		bar.setAttribute("part", "toolbar");
		this.#search = document.createElement("input");
		this.#search.type = "search";
		this.#search.placeholder = "Search";
		this.#search.setAttribute("aria-label", "Search");
		this.#search.addEventListener("input", () => {
			this.#term = this.#search.value.trim();
			void this.#searchChanged();
		});
		bar.append(this.#search);
		this.#scroll = document.createElement("div");
		this.#scroll.setAttribute("part", "scroll");
		this.#head = document.createElement("div");
		this.#head.setAttribute("part", "head");
		this.#head.setAttribute("role", "row");
		this.#body = document.createElement("div");
		this.#body.setAttribute("part", "body");
		this.#body.setAttribute("role", "rowgroup");
		this.#scroll.append(this.#head, this.#body);
		this.#foot = document.createElement("div");
		this.#foot.setAttribute("part", "foot");
		this.#foot.setAttribute("aria-live", "polite");
		this.content.append(bar, this.#scroll, this.#foot);
		this.#scroll.addEventListener("scroll", () => this.#frame());
		this.#body.addEventListener("keydown", (e) => this.#keydown(e));
	}

	override attributeChangedCallback(name?: string): void {
		if (name === "term") {
			this.#term = this.getAttribute("term")?.trim() ?? "";
			this.#search.value = this.#term;
		}
		super.attributeChangedCallback();
	}

	get selected(): Row | null {
		return this.#selected;
	}

	/** The rows that the table shows now. */
	get rows(): Row[] {
		return this.#shown;
	}

	get #pageSize(): number {
		const n = Number(this.getAttribute("page-size"));
		const size = Number.isInteger(n) && n > 0 ? n : DEFAULT_PAGE;
		return this.#source?.server ? Math.min(size, SERVER_PAGE) : size;
	}

	get #key(): string | null {
		return this.getAttribute("key") || (this.hasAttribute("records") ? "id" : null);
	}

	#frame(): void {
		if (this.#raf) return;
		this.#raf = requestAnimationFrame(() => {
			this.#raf = 0;
			this.#paint();
			void this.#more();
		});
	}

	protected override connected(): void {
		this.#resize.observe(this);
	}

	protected override disconnected(): void {
		this.#resize.disconnect();
		cancelAnimationFrame(this.#raf);
		this.#raf = 0;
	}

	protected async load(gen: number): Promise<void> {
		const src = this.getAttribute("src");
		if (src && !this.hasAttribute("records")) {
			this.follow(null);
			this.#source = new UrlSource(new URL(src, this.ownerDocument.baseURI));
		} else this.#source = this.sourceOf(this.getAttribute("data"));
		this.#search.hidden = !this.hasAttribute("search");
		this.#sort = this.getAttribute("sort");
		const key = this.#key;
		this.#scroll.setAttribute("role", key ? "grid" : "table");
		// With a key, the rows hold the tab stop.
		if (key) this.#scroll.removeAttribute("tabindex");
		else this.#scroll.tabIndex = 0;
		// A live change of a server source keeps the rows on screen, and so the focus.
		const again = !!this.#source.server && this.getAttribute("data-state") === "ready";
		this.#rows = [];
		this.#total = null;
		this.#complete = again;
		this.#selected = null;
		if (!again) this.show("loading");
		await this.#fetch(gen, true);
	}

	#query(offset: number, all: boolean): RowsQuery {
		const q: RowsQuery = { copy: this.hasAttribute("records") };
		const server = this.#source?.server;
		const fields = columnSpecs(this.getAttribute("columns"))?.map((c) => c.field);
		if (fields) {
			const key = this.#key;
			q.columns = key && !fields.includes(key) ? [...fields, key] : fields;
		}
		if (this.#sort) q.orderBy = [this.#sort];
		if (server && this.#term) q.search = this.#term;
		q.offset = all ? 0 : offset;
		q.limit = all ? MAX_ROWS : this.#pageSize;
		return q;
	}

	// With no server, sorting and searching need every row, so they read all of them once.
	#wantsAll(): boolean {
		return !this.#source?.server && (!!this.#sort || this.#term !== "");
	}

	async #fetch(gen: number, first: boolean): Promise<void> {
		const source = this.#source as DataSource;
		const all = this.#wantsAll();
		const rs: RowSet = await source.query(this.#query(first || all ? 0 : this.#rows.length, all));
		if (!this.current(gen)) return;
		const rows = first || all ? rs.rows : [...this.#rows, ...rs.rows];
		const columns = await this.#views(rs, rows, first || all);
		if (!this.current(gen)) return;
		this.#rows = rows;
		this.#columns = columns;
		this.#total = rs.total ?? null;
		this.#dataTime = dataTime(rs);
		this.#complete =
			all ||
			(rs.total === undefined
				? rs.rows.length < this.#pageSize
				: rs.rows.length === 0 || rows.length >= rs.total);
		// A server search with no match keeps the search box.
		if (rows.length === 0 && first && !(source.server && this.#term)) {
			this.show("empty", "No rows");
			return;
		}
		this.show("ready");
		this.#header();
		this.#paint();
		this.dispatchEvent(new Event("load"));
		void this.#more();
	}

	/** The columns to draw. A record field gives the label and the format that the list lacks. */
	async #views(rs: RowSet, rows: Row[], fresh: boolean): Promise<View[]> {
		const specs = columnSpecs(this.getAttribute("columns"));
		const columns = rs.columns.length ? rs.columns : inferColumns(rows);
		const picked = (specs ?? columns.map((c): ColumnSpec => ({ field: c.name }))).map((spec) => {
			const column = columns.find((c) => c.name === spec.field) ?? {
				name: spec.field,
				type: /^(created|updated)_at$/.test(spec.field) ? "timestamp" : "string",
			};
			return { spec, column };
		});
		const type = this.getAttribute("records");
		const records = type ? await loadRecords() : null;
		let fields: RecordFieldInfo[] = [];
		if (records && type) {
			const hub = records.RecordsHub.of(this.ownerDocument);
			fields = (await hub.type(type)).fields;
			if (fresh) this.#titles = new Map();
			for (const { spec, column } of picked) {
				const field = fields.find((f) => f.name === column.name);
				if (spec.format || field?.type !== "link" || !field.to) continue;
				// A fast copy has the title beside the id.
				const ids = new Set(
					rows.flatMap((r) =>
						r[column.name] && !r[`${column.name}_title`] ? [String(r[column.name])] : [],
					),
				);
				for (const [id, title] of await hub.titles(field.to, [...ids])) this.#titles.set(id, title);
			}
		}
		return picked.map(({ spec, column }) => {
			const { name } = column;
			const field = fields.find((f) => f.name === name);
			const kind = spec.format?.split(":")[0] ?? field?.type;
			const numeric = spec.format
				? kind === "number" || kind === "money" || kind === "pct"
				: isNumber(column.type);
			return {
				name,
				label:
					spec.label ??
					records?.fieldLabel(field ?? { ...column, label: "", required: false }) ??
					name,
				numeric,
				money: kind === "money",
				bool: kind === "bool" || kind === "yes_no" || (!spec.format && column.type === "bool"),
				priority: spec.priority,
				align: spec.align ?? (numeric ? "end" : undefined),
				node:
					!spec.format && records && field
						? (row) => records.fileValue(field, row[name], spec.label ?? records.fieldLabel(field))
						: undefined,
				text: (row) => {
					const v = row[name] ?? null;
					if (spec.format) return formatText(v, spec.format);
					if (!records || !field) return cellText(v, column);
					if (field.type === "link" && v)
						return String(row[`${name}_title`] ?? this.#titles.get(String(v)) ?? v);
					return records.fieldText(v, field);
				},
			};
		});
	}

	async #more(): Promise<void> {
		if (this.#loading || this.#complete || this.#wantsAll()) return;
		const last = Math.ceil(
			(this.#scroll.scrollTop + this.#scroll.clientHeight) / this.#rowHeight(),
		);
		if (last < this.#rows.length - NEAR_END) return;
		this.#loading = true;
		const gen = this.next();
		try {
			await this.#fetch(gen, false);
		} catch (err) {
			if (this.current(gen)) this.fail(err);
		} finally {
			this.#loading = false;
		}
	}

	async #searchChanged(): Promise<void> {
		const gen = this.next();
		const server = !!this.#source?.server;
		// No next page of the old term while the new one loads.
		if (server) this.#complete = true;
		try {
			if (server || (this.#term !== "" && !this.#complete)) await this.#fetch(gen, true);
			else if (this.current(gen)) this.#paint();
			if (this.current(gen)) this.#scroll.scrollTop = 0;
		} catch (err) {
			if (this.current(gen)) this.fail(err);
		}
	}

	#visible(): Row[] {
		const term = this.#term.toLowerCase();
		if (term === "" || this.#source?.server) return this.#rows;
		return this.#rows.filter((r) =>
			Object.values(r).some(
				(v) => typeof v !== "boolean" && v !== null && String(v).toLowerCase().includes(term),
			),
		);
	}

	// A hidden table has no width, and it counts as wide.
	get #width(): number {
		return this.clientWidth || Number.POSITIVE_INFINITY;
	}

	#cards(): boolean {
		const layout = this.getAttribute("layout");
		return layout === "cards" || (layout === "auto" && this.#width < CARDS_BELOW);
	}

	#rowHeight(): number {
		return this.#cards() ? CARD_HEIGHT : ROW_HEIGHT;
	}

	#wide(): View[] {
		const width = this.#width;
		return this.#columns.filter((c) => width >= (HIDE_BELOW[c.priority ?? 1] ?? 0));
	}

	#layout(): string {
		return this.#cards()
			? "cards"
			: this.#wide()
					.map((c) => c.name)
					.join();
	}

	#grid(columns: View[]): string {
		return columns.map((c) => (c.numeric ? "minmax(80px, 0.6fr)" : "minmax(100px, 1fr)")).join(" ");
	}

	#header(): void {
		const columns = this.#wide();
		this.#head.style.display = this.#cards() ? "none" : "";
		this.#head.style.gridTemplateColumns = this.#grid(columns);
		this.#head.replaceChildren(
			...columns.map((c) => {
				const cell = document.createElement("div");
				cell.setAttribute("role", "columnheader");
				if (c.align) cell.setAttribute("data-align", c.align);
				const name = c.name.replace(/^-/, "");
				const active = this.#sort?.replace(/^-/, "") === name;
				cell.setAttribute(
					"aria-sort",
					active ? (this.#sort?.startsWith("-") ? "descending" : "ascending") : "none",
				);
				const b = document.createElement("button");
				b.type = "button";
				b.textContent = c.label + (active ? (this.#sort?.startsWith("-") ? " ▾" : " ▴") : "");
				b.addEventListener("click", () => this.#sortBy(name));
				cell.append(b);
				return cell;
			}),
		);
	}

	#sortBy(name: string): void {
		const cur = this.#sort;
		this.#sort = cur === name ? `-${name}` : cur === `-${name}` ? null : name;
		this.#rows = [];
		this.#complete = !!this.#source?.server;
		const gen = this.next();
		this.show("loading");
		this.#fetch(gen, true).catch((err) => this.current(gen) && this.fail(err));
	}

	#paint(): void {
		const rows = this.#visible();
		this.#shown = rows;
		this.#drawn = this.#layout();
		const cards = this.#cards();
		const height = this.#rowHeight();
		const key = this.#key;
		const top = this.#scroll.scrollTop;
		const first = Math.max(0, Math.floor(top / height) - OVERSCAN);
		const last = Math.min(
			rows.length,
			Math.ceil((top + (this.#scroll.clientHeight || 360)) / height) + OVERSCAN,
		);
		this.#body.style.height = `${rows.length * height}px`;
		const columns = this.#wide();
		const grid = this.#grid(columns);
		const indexes = Array.from({ length: Math.max(0, last - first) }, (_, i) => first + i);
		// The row with the tab stop is always in the page, also out of the view.
		const stop = key ? this.#activeIndex(rows, key) : -1;
		if (stop >= 0 && stop < first) indexes.unshift(stop);
		else if (stop >= last) indexes.push(stop);
		const focused = this.shadow.activeElement?.getAttribute("part") === "row";
		const headRows = cards ? 0 : 1;
		const out = indexes.map((i) => {
			const r = rows[i] as Row;
			const el = document.createElement("div");
			el.setAttribute("part", "row");
			el.setAttribute("role", "row");
			el.style.top = `${i * height}px`;
			el.setAttribute("aria-selected", String(r === this.#selected));
			if (key) {
				el.dataset.row = String(r[key] ?? "");
				el.tabIndex = i === stop ? 0 : -1;
				el.setAttribute("aria-rowindex", String(i + 1 + headRows));
			}
			const role = key ? "gridcell" : "cell";
			if (cards) {
				el.toggleAttribute("data-card", true);
				el.append(...this.#card(r, role));
			} else {
				el.style.gridTemplateColumns = grid;
				for (const c of columns) {
					const cell = this.#cell(role, c.text(r));
					const node = c.node?.(r);
					if (node) cell.replaceChildren(node);
					if (c.align) cell.setAttribute("data-align", c.align);
					el.append(cell);
				}
			}
			el.addEventListener("click", () => this.#select(r));
			return el;
		});
		this.#body.replaceChildren(...out);
		if (focused) out[indexes.indexOf(stop)]?.focus({ preventScroll: true });
		const known = this.#term === "" || this.#source?.server;
		if (key) {
			const count = known ? (this.#total ?? (this.#complete ? rows.length : null)) : rows.length;
			this.#scroll.setAttribute("aria-rowcount", String(count === null ? -1 : count + headRows));
		} else this.#scroll.removeAttribute("aria-rowcount");
		const more = this.#complete ? "" : "+";
		const count =
			rows.length === 0
				? "No match"
				: `${rows.length}${known ? more : ""}${this.#total !== null && known ? ` of ${this.#total}` : ""} rows`;
		this.#foot.textContent = [count, this.#dataTime].filter(Boolean).join(" · ");
	}

	#cell(role: string, text: string): HTMLElement {
		const cell = document.createElement("div");
		cell.setAttribute("part", "cell");
		cell.setAttribute("role", role);
		cell.textContent = text;
		return cell;
	}

	// The first priority 1 column is the title, a money or number column the value.
	#card(row: Row, role: string): HTMLElement[] {
		const columns = this.#columns;
		const title = columns.find((c) => c.priority === 1) ?? columns[0];
		const rest = columns.filter((c) => c !== title);
		const value = rest.find((c) => c.money) ?? rest.find((c) => c.numeric);
		const facts = rest
			.filter((c) => c !== value)
			.sort((a, b) => (a.priority ?? 1) - (b.priority ?? 1))
			.flatMap((c): (Node | string)[] => {
				const node = c.node?.(row);
				if (node) return [node];
				const text = c.text(row);
				if (!text || text === "—") return [];
				return [c.bool ? `${c.label}: ${text}` : text];
			})
			.slice(0, 2);
		const part = (name: string, text: string) => {
			const el = this.#cell(role, text);
			el.dataset.cardPart = name;
			return el;
		};
		const line = part("facts", "");
		line.append(
			...facts.map((f) => {
				const el = document.createElement("span");
				el.append(f);
				return el;
			}),
		);
		return [part("title", title?.text(row) ?? ""), part("value", value?.text(row) ?? ""), line];
	}

	#activeIndex(rows: Row[], key: string): number {
		const i = rows.findIndex((r) => String(r[key] ?? "") === this.#active);
		return i < 0 && rows.length ? 0 : i;
	}

	#keydown(e: KeyboardEvent): void {
		const key = this.#key;
		if (!key) return;
		const rows = this.#shown;
		const at = this.#activeIndex(rows, key);
		const row = rows[at];
		if (!row) return;
		if (e.key === "Enter" || e.key === " ") {
			e.preventDefault();
			if (!e.repeat) this.#select(row);
			return;
		}
		const to = { ArrowUp: at - 1, ArrowDown: at + 1, Home: 0, End: rows.length - 1 }[e.key];
		if (to === undefined) return;
		e.preventDefault();
		const next = rows[Math.min(rows.length - 1, Math.max(0, to))] as Row;
		this.#active = String(next[key] ?? "");
		this.#paint();
		const el = this.#body.querySelector<HTMLElement>('[tabindex="0"]');
		el?.focus({ preventScroll: true });
		// The sticky header covers the top of the box.
		el?.scrollIntoView({ block: "nearest" });
	}

	#select(row: Row): void {
		const key = this.#key;
		this.#selected = row;
		if (key) this.#active = String(row[key] ?? "");
		this.#paint();
		this.dispatchEvent(new CustomEvent("select", { detail: { row }, bubbles: true }));
		if (key)
			this.dispatchEvent(
				new CustomEvent("open", {
					detail: { row, key: this.#active },
					bubbles: true,
					composed: true,
				}),
			);
	}
}

function inferColumns(rows: Row[]): Column[] {
	return Object.entries(rows[0] ?? {}).map(([name, v]) => ({
		name,
		type: typeof v === "number" ? "float64" : typeof v === "boolean" ? "bool" : "string",
	}));
}
