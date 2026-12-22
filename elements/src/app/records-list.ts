// What t-list and t-cards share: the query, the pages, and the open of a row.
import { loadRecords, type RecordRow } from "@trebi/elements";
import type { Where } from "../data/types";
import type { RecordTypeInfo } from "../runtime/protocol";
import { RecordsElement, type Titles } from "./records-element";

/** A row as the part draws it. */
export type Item = {
	key: string;
	title: string;
	subtitle?: string;
	meta?: string;
	value?: string;
	image?: string;
	group?: string;
	href?: string;
};

const STYLE = `
[part~="row"], [part~="card"] { min-width: 0; text-align: left; text-decoration: none; color: var(--t-foreground); cursor: pointer; }
a:focus-visible, button:focus-visible { outline: 2px solid var(--t-primary); outline-offset: -2px; }
[part="title"] { font-weight: 500; overflow-wrap: anywhere; }
[part="subtitle"], [part="meta"] { color: var(--t-muted-foreground); font-size: 13px; overflow-wrap: anywhere; }
[part="value"] { font-variant-numeric: tabular-nums; white-space: nowrap; }
[part="more"] { display: block; width: 100%; min-height: 44px; margin-top: 8px; }
[role="alert"] { margin: 8px 0 0; color: var(--t-fail); font-size: 13px; }
`;

export abstract class RecordsList extends RecordsElement {
	protected abstract readonly pageSize: number;
	#items: Item[] = [];
	#rows = new Map<string, unknown>();
	#more = false;
	#error = "";

	constructor(style: string) {
		super(STYLE + style);
		this.content.addEventListener("click", (e) => this.#click(e));
	}

	override attributeChangedCallback(): void {
		// Another query starts at the first page.
		this.#items = [];
		super.attributeChangedCallback();
	}

	/** The fields that the part reads, besides the title. */
	protected abstract fields(): string[];

	/** A row of the records as an item. */
	protected abstract item(row: RecordRow, text: (name: string) => string): Partial<Item>;

	/** Puts the items into the content, in place of the old ones. */
	protected abstract draw(items: Item[]): Node[];

	protected async load(gen: number): Promise<void> {
		if (!this.hasAttribute("records") && this.literal()) return;
		if (this.#items.length === 0) this.show("loading");
		await this.#read(gen, 0, Math.max(this.#size(), this.#items.length));
	}

	/** Shows the items of the page itself. False: the part takes none. */
	protected literal(): boolean {
		return false;
	}

	protected present(items: Item[], rows: Map<string, unknown>, total: number, more = false): void {
		this.#items = items;
		this.#rows = rows;
		this.#more = more;
		this.#error = "";
		if (items.length === 0) this.empty(this.getAttribute("empty-text") ?? "Nothing here yet");
		else {
			this.show("ready");
			this.#paint();
		}
		this.dispatchEvent(new CustomEvent("load", { detail: { total } }));
	}

	#size(): number {
		const n = Number(this.getAttribute("page-size"));
		return Number.isInteger(n) && n > 0 ? n : this.pageSize;
	}

	async #read(gen: number, offset: number, limit: number): Promise<void> {
		const { hub, type } = await this.open();
		const { RecordsStore } = await loadRecords();
		const where = this.getAttribute("where");
		const store = RecordsStore.of(
			this,
			type.name,
			where ? (JSON.parse(where) as Where) : undefined,
		);
		const rs = await store.query({
			orderBy: this.getAttribute("sort")?.split(",").filter(Boolean),
			search: this.getAttribute("term") || undefined,
			offset,
			limit,
		});
		const rows = rs.rows as RecordRow[];
		const used = type.fields.filter((f) => this.fields().includes(f.name));
		const titles = await this.titles(hub, used, rows);
		if (!this.current(gen)) return;
		this.watch(hub, [type.name, ...used.flatMap((f) => f.to ?? [])]);
		const items = rows.map((row) => this.#item(type, titles, row));
		const byId = new Map<string, unknown>(rows.map((r) => [r.id, r]));
		const all = offset ? [...this.#items, ...items] : items;
		const total = rs.total ?? all.length;
		this.present(
			all,
			offset ? new Map([...this.#rows, ...byId]) : byId,
			total,
			rows.length > 0 && all.length < total,
		);
	}

	#item(type: RecordTypeInfo, titles: Titles, row: RecordRow): Item {
		const text = (name: string) => this.text(type, titles, row, name);
		const titleField = this.getAttribute("title-field");
		return {
			...this.item(row, text),
			key: row.id,
			title: (titleField && text(titleField)) || row.title,
			href: this.getAttribute("href")?.replaceAll("{id}", encodeURIComponent(row.id)),
		};
	}

	#paint(): void {
		const focused = (this.shadow.activeElement as HTMLElement | null)?.dataset.row;
		const nodes = this.draw(this.#items);
		if (this.#more) {
			const more = document.createElement("button");
			more.type = "button";
			more.setAttribute("part", "more");
			more.textContent = "Show more";
			more.addEventListener("click", () => void this.#showMore(more));
			nodes.push(more);
		}
		if (this.#error) {
			const error = document.createElement("p");
			error.setAttribute("role", "alert");
			error.textContent = this.#error;
			nodes.push(error);
		}
		this.content.replaceChildren(...nodes);
		if (focused) this.#row(focused)?.focus();
	}

	#row(key: string): HTMLElement | undefined {
		return [...this.content.querySelectorAll<HTMLElement>("[data-row]")].find(
			(el) => el.dataset.row === key,
		);
	}

	// A failed page keeps the rows that the part has.
	async #showMore(button: HTMLButtonElement): Promise<void> {
		const gen = this.next();
		const at = this.#items.length;
		button.disabled = true;
		try {
			await this.#read(gen, at, this.#size());
			// The button moved, so the focus goes to the first new row.
			const first = this.#items[at];
			if (first) this.#row(first.key)?.focus();
		} catch (err) {
			if (!this.current(gen)) return;
			this.#error = err instanceof Error ? err.message : String(err);
			this.#paint();
		}
	}

	/** A link or a button that opens one item. */
	protected control(part: "row" | "card", item: Item): HTMLElement {
		const el = document.createElement(item.href ? "a" : "button");
		if (item.href) el.setAttribute("href", item.href);
		else el.setAttribute("type", "button");
		el.setAttribute("part", part);
		el.dataset.row = item.key;
		return el;
	}

	protected span(name: string, text: string): HTMLElement {
		const el = document.createElement("span");
		el.setAttribute("part", name);
		el.textContent = text;
		return el;
	}

	#click(e: Event): void {
		const el = (e.target as Element).closest<HTMLElement>("[data-row]");
		if (!el) return;
		const id = el.dataset.row as string;
		const open = new CustomEvent("open", {
			detail: { id, row: this.#rows.get(id) },
			bubbles: true,
			composed: true,
			cancelable: true,
		});
		if (!this.dispatchEvent(open)) e.preventDefault();
	}
}
