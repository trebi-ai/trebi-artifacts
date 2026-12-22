import type { RecordRow } from "@trebi/elements";
import { type Item, RecordsList } from "./records-list";

type Literal = Omit<Item, "image" | "group" | "files">;

const STYLE = `
[part="list"] { display: flex; flex-direction: column; gap: 16px; }
ul { list-style: none; margin: 0; padding: 0; background: var(--t-panel); border: 1px solid var(--t-border); border-radius: var(--t-radius); overflow: hidden; }
li + li { border-top: 1px solid var(--t-border); }
[part="row"] { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 48px; padding: 8px 12px; background: none; border: 0; border-radius: 0; }
[part="row"]:hover { background: var(--t-accent); }
li { display: flex; flex-wrap: wrap; align-items: center; }
li [part="row"] { flex: 1; }
li > a { display: flex; align-items: center; min-height: 44px; padding: 0 12px; color: var(--t-primary); overflow-wrap: anywhere; }
[part="row"] img { flex: none; width: 40px; height: 40px; object-fit: cover; border-radius: var(--t-radius); }
.main { display: flex; flex: 1; min-width: 0; flex-direction: column; }
[part="meta"] { font-size: 12px; }
[part="group-heading"] { margin: 0 0 6px; padding: 0 12px; font-size: 13px; font-weight: 600; color: var(--t-muted-foreground); }
`;

/** A list of records, or of the items that the page gives. */
export class TList extends RecordsList {
	static observedAttributes = [
		"records",
		"where",
		"sort",
		"term",
		"title-field",
		"subtitle-field",
		"meta-fields",
		"value-field",
		"group",
		"href",
		"page-size",
		"empty-text",
		"items",
	];
	protected readonly pageSize = 50;

	constructor() {
		super(STYLE);
	}

	#meta(): string[] {
		const text = this.getAttribute("meta-fields");
		return text ? (JSON.parse(text) as string[]) : [];
	}

	protected fields(): string[] {
		const names = ["title-field", "subtitle-field", "value-field", "group"];
		return [...names.flatMap((n) => this.getAttribute(n) ?? []), ...this.#meta()];
	}

	protected item(_row: RecordRow, text: (name: string) => string): Partial<Item> {
		const of = (attr: string) => {
			const name = this.getAttribute(attr);
			return name ? text(name) : undefined;
		};
		return {
			subtitle: of("subtitle-field"),
			value: of("value-field"),
			meta: this.#meta().map(text).filter(Boolean).join(" · "),
			group: of("group"),
		};
	}

	protected override literal(): boolean {
		const items = JSON.parse(this.getAttribute("items") ?? "[]") as Literal[];
		this.present(items, new Map(items.map((i) => [i.key, i])), items.length);
		return true;
	}

	protected draw(items: Item[]): Node[] {
		const list = document.createElement("div");
		list.setAttribute("part", "list");
		if (!this.getAttribute("group")) list.append(this.#list(items));
		else {
			const groups = new Map<string, Item[]>();
			for (const item of items) {
				const name = item.group || "Other";
				const group = groups.get(name);
				if (group) group.push(item);
				else groups.set(name, [item]);
			}
			let n = 0;
			for (const [name, rows] of groups) {
				const section = document.createElement("section");
				section.setAttribute("part", "group");
				const heading = document.createElement("h3");
				heading.setAttribute("part", "group-heading");
				heading.id = `group-${n++}`;
				heading.textContent = name;
				const ul = this.#list(rows);
				ul.setAttribute("aria-labelledby", heading.id);
				section.append(heading, ul);
				list.append(section);
			}
		}
		return [list];
	}

	#list(items: Item[]): HTMLUListElement {
		const ul = document.createElement("ul");
		ul.setAttribute("role", "list");
		for (const item of items) {
			const row = this.control("row", item.key, item.href);
			const main = document.createElement("span");
			main.className = "main";
			main.append(this.span("title", item.title));
			if (item.subtitle) main.append(this.span("subtitle", item.subtitle));
			if (item.meta) main.append(this.span("meta", item.meta));
			const files = item.files ?? [];
			row.append(...files.filter((f) => f.localName === "img"), main);
			if (item.value) row.append(this.span("value", item.value));
			const li = document.createElement("li");
			// A link cannot be inside the row, which is a control.
			li.append(row, ...files.filter((f) => f.localName === "a"));
			ul.append(li);
		}
		return ul;
	}
}
