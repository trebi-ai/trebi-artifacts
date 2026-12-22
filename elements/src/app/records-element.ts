// The base of the parts that show records.
import { loadRecords, type RecordChange, type RecordRow, TElement } from "@trebi/elements";
import type { RecordFieldInfo, RecordTypeInfo } from "../runtime/protocol";
import { TOUCH } from "./base";
import { fieldText } from "./format";

type Hub = InstanceType<Awaited<ReturnType<typeof loadRecords>>["RecordsHub"]>;
/** The titles of the linked records by id. */
export type Titles = Map<string, string>;

const STYLE = `
*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
textarea { font: inherit; color: inherit; background: var(--t-background); border: 1px solid var(--t-border-strong); border-radius: var(--t-radius); padding: 6px 8px; min-width: 0; }
@media ${TOUCH} {
	button, input, select, textarea { min-height: 44px; min-width: 44px; }
	input, select, textarea { font-size: 16px; }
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

	/** The empty state, with t-empty. */
	protected empty(heading: string): void {
		this.show("empty");
		const note = document.createElement("t-empty");
		note.setAttribute("heading", heading);
		this.status.replaceChildren(note);
	}
}
