import { loadRecords, type RecordChange, type RecordRow } from "@trebi/elements";
import type { RecordFieldInfo, RecordTypeInfo } from "../runtime/protocol";
import { TOUCH } from "./base";
import { fileLink, imageButton } from "./files";
import { fieldLabel, fieldText } from "./format";
import { RecordsElement, type Titles } from "./records-element";

const STYLE = `
:host { container-type: inline-size; }
[part="list"] { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px 24px; margin: 0; }
:host([columns="2"]) [part="list"] { grid-template-columns: repeat(2, minmax(0, 1fr)); }
@container (min-width: 600px) {
	:host(:not([columns="1"])) [part="list"] { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
[part="label"] { font-size: 12px; color: var(--t-muted-foreground); }
[part="value"] { margin: 2px 0 0; overflow-wrap: anywhere; white-space: pre-wrap; }
.thumb { padding: 0; border: 0; background: none; border-radius: var(--t-radius); overflow: hidden; cursor: pointer; }
img { display: block; max-width: 100%; max-height: 256px; }
a { color: var(--t-primary); }
@media ${TOUCH} {
	a { display: inline-block; min-width: 44px; min-height: 44px; padding: 12px 0; margin: -12px 0; }
}
`;

/** The fields of one record. */
export class TRecord extends RecordsElement {
	static observedAttributes = ["records", "record-id", "fields", "columns"];
	#record: RecordRow | null = null;
	linkHref = (type: string, id: string): string =>
		`#/${encodeURIComponent(type)}/${encodeURIComponent(id)}`;

	constructor() {
		super(STYLE);
	}

	get record(): RecordRow | null {
		return this.#record;
	}

	protected override changed(change: RecordChange): void {
		// Another record of the same type does not change this one.
		if (
			change.type === this.getAttribute("records") &&
			change.id !== this.getAttribute("record-id")
		)
			return;
		this.schedule();
	}

	protected async load(gen: number): Promise<void> {
		const id = this.getAttribute("record-id") ?? "";
		if (this.#record?.id !== id) {
			this.#record = null;
			this.show("loading");
		}
		const { hub, type } = await this.open();
		const { rowOf } = await loadRecords();
		const names = this.getAttribute("fields");
		const fields = names
			? (JSON.parse(names) as string[]).flatMap(
					(name) => type.fields.find((f) => f.name === name) ?? [],
				)
			: type.fields;
		let row: RecordRow;
		try {
			row = rowOf(await hub.client(type.name).get(id));
		} catch (err) {
			if ((err as { code?: string }).code !== "not_found") throw err;
			if (!this.current(gen)) return;
			this.#record = null;
			this.watch(hub, [type.name]);
			this.empty("This item is not here");
			this.dispatchEvent(new CustomEvent("missing", { bubbles: true, composed: true }));
			return;
		}
		const titles = await this.titles(hub, fields, [row]);
		if (!this.current(gen)) return;
		this.#record = row;
		this.watch(hub, [type.name, ...fields.flatMap((f) => f.to ?? [])]);
		this.#render(type, fields, titles, row);
		this.show("ready");
		this.dispatchEvent(new CustomEvent("load", { detail: { row } }));
	}

	#render(type: RecordTypeInfo, fields: RecordFieldInfo[], titles: Titles, row: RecordRow): void {
		const list = document.createElement("dl");
		list.setAttribute("part", "list");
		list.setAttribute("aria-label", type.label);
		for (const f of fields) {
			const label = document.createElement("dt");
			label.setAttribute("part", "label");
			label.textContent = fieldLabel(f);
			const value = document.createElement("dd");
			value.setAttribute("part", "value");
			value.append(this.#value(f, titles, row[f.name]));
			const pair = document.createElement("div");
			pair.append(label, value);
			list.append(pair);
		}
		this.content.replaceChildren(list);
	}

	#value(f: RecordFieldInfo, titles: Titles, value: unknown): Node | string {
		if (value && f.type === "link" && f.to) {
			const a = document.createElement("a");
			a.href = this.linkHref(f.to, String(value));
			a.textContent = titles.get(String(value)) ?? String(value);
			return a;
		}
		if (value && f.type === "image") return imageButton(String(value), fieldLabel(f));
		if (value && f.type === "file") return fileLink(String(value));
		return fieldText(value, f);
	}
}
