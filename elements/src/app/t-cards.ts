import type { RecordRow } from "@trebi/elements";
import { fileSrc } from "./format";
import { type Item, RecordsList } from "./records-list";

const STYLE = `
[part="grid"] { display: grid; gap: 12px; list-style: none; margin: 0; padding: 0; }
li { display: flex; min-width: 0; }
[part="card"] { display: flex; flex-direction: column; align-items: stretch; width: 100%; padding: 0; background: var(--t-panel); border: 1px solid var(--t-border); border-radius: var(--t-radius); overflow: hidden; }
[part="card"]:hover { border-color: var(--t-border-strong); background: var(--t-accent); }
[part="image"] { display: flex; align-items: center; justify-content: center; width: 100%; aspect-ratio: 4 / 3; object-fit: cover; background: var(--t-muted); color: var(--t-muted-foreground); font-size: 24px; font-weight: 600; }
.text { display: flex; flex-direction: column; gap: 2px; padding: 8px 12px 12px; }
`;

const initials = (title: string) =>
	title
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((w) => [...w][0])
		.join("")
		.toUpperCase();

/** A grid of records as cards. */
export class TCards extends RecordsList {
	static observedAttributes = [
		"records",
		"where",
		"sort",
		"term",
		"image-field",
		"title-field",
		"subtitle-field",
		"value-field",
		"href",
		"min-width",
		"page-size",
		"empty-text",
	];
	protected readonly pageSize = 48;

	constructor() {
		super(STYLE);
	}

	protected fields(): string[] {
		const names = ["title-field", "subtitle-field", "value-field"];
		return names.flatMap((n) => this.getAttribute(n) ?? []);
	}

	protected item(row: RecordRow, text: (name: string) => string): Partial<Item> {
		const of = (attr: string) => {
			const name = this.getAttribute(attr);
			return name ? text(name) : undefined;
		};
		const image = this.getAttribute("image-field");
		return {
			subtitle: of("subtitle-field"),
			value: of("value-field"),
			image: image ? String(row[image] ?? "") : "",
		};
	}

	protected draw(items: Item[]): Node[] {
		const grid = document.createElement("ul");
		grid.setAttribute("part", "grid");
		grid.setAttribute("role", "list");
		const min = Number(this.getAttribute("min-width")) || 160;
		grid.style.gridTemplateColumns = `repeat(auto-fill, minmax(min(${min}px, 100%), 1fr))`;
		for (const item of items) {
			const card = this.control("card", item.key, item.href);
			const text = document.createElement("span");
			text.className = "text";
			text.append(this.span("title", item.title));
			if (item.subtitle) text.append(this.span("subtitle", item.subtitle));
			if (item.value) text.append(this.span("value", item.value));
			card.append(this.#image(item), text);
			const li = document.createElement("li");
			li.append(card);
			grid.append(li);
		}
		return [grid];
	}

	// With no picture, the card shows the first letters of the title.
	#image(item: Item): HTMLElement {
		const letters = this.span("image", initials(item.title));
		letters.setAttribute("aria-hidden", "true");
		if (!item.image) return letters;
		const img = document.createElement("img");
		img.setAttribute("part", "image");
		img.loading = "lazy";
		img.alt = item.title;
		img.src = fileSrc(item.image);
		img.addEventListener("error", () => img.replaceWith(letters));
		return img;
	}
}
