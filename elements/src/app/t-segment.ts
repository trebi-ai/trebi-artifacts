import { KitElement } from "./base";
import { icon } from "./icons";

type Item = { value: string; label: string; icon?: string };

const STYLE = `
[part="group"] { display: inline-flex; max-width: 100%; gap: 2px; padding: 2px; background: var(--t-muted); border-radius: var(--t-radius); overflow-x: auto; }
[part="item"] { border: 0; background: none; white-space: nowrap; border-radius: 6px; color: var(--t-muted-foreground); }
[part="item"][aria-checked="true"] { background: var(--t-panel); color: var(--t-foreground); font-weight: 600; box-shadow: 0 0 0 1px var(--t-border-strong); }
[part="item"]:focus-visible { outline-offset: -2px; }
`;

const STEP: Record<string, number> = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };

/** A switch between a few views or values. */
export class TSegment extends KitElement {
	static observedAttributes = ["items", "value", "label"];
	readonly #group = document.createElement("div");

	constructor() {
		super(STYLE);
		this.#group.setAttribute("part", "group");
		this.#group.setAttribute("role", "radiogroup");
		this.#group.addEventListener("keydown", (e) => this.#key(e));
		this.root.append(this.#group);
	}

	get value(): string {
		return this.getAttribute("value") ?? "";
	}

	set value(v: string) {
		this.setAttribute("value", v);
	}

	attributeChangedCallback(name: string): void {
		if (name === "label") this.#group.setAttribute("aria-label", this.getAttribute("label") ?? "");
		else if (name === "items") this.#render();
		else this.#mark();
	}

	#render(): void {
		this.#group.replaceChildren(
			...this.json<Item[]>("items", []).map((item) => {
				const b = document.createElement("button");
				b.type = "button";
				b.value = item.value;
				b.setAttribute("part", "item");
				b.setAttribute("role", "radio");
				if (item.icon) b.append(icon(item.icon));
				b.append(item.label);
				b.addEventListener("click", () => this.#select(item.value));
				return b;
			}),
		);
		this.#mark();
	}

	#items(): HTMLButtonElement[] {
		return [...this.#group.querySelectorAll("button")];
	}

	/** Checks the item of the value. It alone is a tab stop; with no match, the first is. */
	#mark(): void {
		const items = this.#items();
		const current = items.find((b) => b.value === this.value);
		for (const b of items) {
			b.setAttribute("aria-checked", String(b === current));
			b.tabIndex = b === (current ?? items[0]) ? 0 : -1;
		}
	}

	#select(value: string): void {
		if (value === this.value) return;
		this.value = value;
		this.emit("change", { value });
	}

	#key(e: KeyboardEvent): void {
		const step = STEP[e.key];
		const items = this.#items();
		const at = items.indexOf(e.target as HTMLButtonElement);
		if (!step || at < 0) return;
		e.preventDefault();
		const next = items[(at + step + items.length) % items.length] as HTMLButtonElement;
		next.focus();
		this.#select(next.value);
	}
}
