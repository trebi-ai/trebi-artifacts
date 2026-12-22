// The base of the parts that show records.
import { loadRecords, type RecordChange, type RecordRow, TElement } from "@trebi/elements";
import type { RecordFieldInfo, RecordTypeInfo } from "../runtime/protocol";
import { TOUCH } from "./base";
import { fieldText } from "./format";

type Hub = InstanceType<Awaited<ReturnType<typeof loadRecords>>["RecordsHub"]>;
/** An element with its attributes and children. */
export function node<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	attrs: Record<string, string> = {},
	...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
	const el = document.createElement(tag);
	for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
	el.append(...children);
	return el;
}

/** The titles of the linked records by id. */
export type Titles = Map<string, string>;

const STYLE = `
*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
textarea { font: inherit; color: inherit; background: var(--t-background); border: 1px solid var(--t-border-strong); border-radius: var(--t-radius); padding: 6px 8px; min-width: 0; }
@media ${TOUCH} {
	button, input, select, textarea { min-height: 44px; min-width: 44px; }
	input, select, textarea { font-size: 16px; }
	/* WebKit gives a native select no min-height, so the part draws the arrow. */
	select { -webkit-appearance: none; appearance: none; padding-right: 32px; background-image: linear-gradient(45deg, transparent 50%, var(--t-muted-foreground) 50%), linear-gradient(135deg, var(--t-muted-foreground) 50%, transparent 50%); background-position: right 16px center, right 11px center; background-size: 5px 5px; background-repeat: no-repeat; }
}
`;

export abstract class RecordsElement extends TElement {
	#hub: Hub | null = null;
	#types: string[] = [];
	readonly #onChange = (e: Event) => {
		const change = (e as CustomEvent<RecordChange>).detail;
		if (change.action === "reload" || this.#types.includes(change.type)) this.changed(change);
	};

	constructor(style: string) {
		super(STYLE + style);
	}

	protected override disconnected(): void {
		this.#hub?.removeEventListener("change", this.#onChange);
		this.#hub = null;
	}

	/** A record that the element shows can differ now. */
	protected changed(_change: RecordChange): void {
		this.schedule();
	}

	/** The type that the `records` attribute names, and the hub of the page. */
	protected async open(): Promise<{ hub: Hub; type: RecordTypeInfo }> {
		const name = this.getAttribute("records");
		if (!name) throw new Error("Set the records attribute to the name of a record type");
		const { RecordsHub } = await loadRecords();
		const hub = RecordsHub.of(this.ownerDocument);
		return { hub, type: await hub.type(name) };
	}

	/** Calls `changed` for a change of these types, until the element leaves the page. */
	protected watch(hub: Hub, types: string[]): void {
		this.#types = types;
		if (!this.isConnected || this.#hub === hub) return;
		this.#hub?.removeEventListener("change", this.#onChange);
		this.#hub = hub;
		hub.addEventListener("change", this.#onChange);
	}

	/** Reads the titles of the records that the link fields of the rows name. */
	protected async titles(hub: Hub, fields: RecordFieldInfo[], rows: RecordRow[]): Promise<Titles> {
		const ids = new Map<string, Set<string>>();
		for (const f of fields) {
			if (f.type !== "link" || !f.to) continue;
			const set = ids.get(f.to) ?? new Set();
			for (const row of rows) if (row[f.name]) set.add(String(row[f.name]));
			if (set.size) ids.set(f.to, set);
		}
		const found = await Promise.all(
			[...ids].map(async ([type, set]) => [...(await hub.titles(type, [...set]))]),
		);
		return new Map(found.flat());
	}

	/** The text of one field of a row. It is empty when the row has no value. */
	protected text(type: RecordTypeInfo, titles: Titles, row: RecordRow, name: string): string {
		const value: unknown = row[name];
		if (value === null || value === undefined || value === "") return "";
		const field = type.fields.find((f) => f.name === name);
		if (!field) {
			const time = name === "created_at" || name === "updated_at";
			return time
				? fieldText(value, { name, label: "", type: "datetime", required: false })
				: String(value);
		}
		if (field.type === "link") return titles.get(String(value)) ?? String(value);
		return fieldText(value, field);
	}

	/** The `href` attribute for one record. */
	protected link(id: string): string | undefined {
		return this.getAttribute("href")?.replaceAll("{id}", encodeURIComponent(id));
	}

	/** A link or a button that opens one record. A click on it goes to `opened`. */
	protected control(part: string, key: string, href?: string): HTMLElement {
		const el = node(href ? "a" : "button", href ? { href } : { type: "button" });
		el.setAttribute("part", part);
		el.dataset.row = key;
		return el;
	}

	protected span(part: string, text: string): HTMLElement {
		return node("span", { part }, text);
	}

	/** Sends a bubbling, composed event. False means that a listener canceled it. */
	protected emit(name: string, detail: unknown, cancelable = false): boolean {
		return this.dispatchEvent(
			new CustomEvent(name, { detail, cancelable, bubbles: true, composed: true }),
		);
	}

	/** Sends `open` for a click on a control. A cancel stops the link. */
	protected opened(e: Event, rows: ReadonlyMap<string, unknown>): void {
		const id = (e.target as Element).closest<HTMLElement>("[data-row]")?.dataset.row;
		if (id === undefined) return;
		if (!this.emit("open", { id, row: rows.get(id) }, true)) e.preventDefault();
	}

	/** The empty state, with t-empty. */
	protected empty(heading: string): void {
		this.show("empty");
		const note = document.createElement("t-empty");
		note.setAttribute("heading", heading);
		this.status.replaceChildren(note);
	}
}
