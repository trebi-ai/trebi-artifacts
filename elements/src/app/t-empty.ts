import { KitElement } from "./base";
import { icon } from "./icons";

const STYLE = `
[part="box"] { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 32px 16px; text-align: center; }
svg { width: 32px; height: 32px; color: var(--t-muted-foreground); }
h2 { margin: 0; font-size: 15px; font-weight: 600; }
p { margin: 0; max-width: 360px; color: var(--t-muted-foreground); }
.actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin-top: 8px; }
`;

/** What a screen shows when it has nothing: what comes here, and the next step. */
export class TEmpty extends KitElement {
	static observedAttributes = ["icon", "heading", "text"];
	readonly #box = document.createElement("div");
	readonly #actions = document.createElement("div");

	constructor() {
		super(STYLE);
		this.#box.setAttribute("part", "box");
		this.#actions.className = "actions";
		this.#actions.append(document.createElement("slot"));
		this.root.append(this.#box);
		this.attributeChangedCallback();
	}

	attributeChangedCallback(): void {
		const parts: Element[] = [];
		const name = this.getAttribute("icon");
		if (name) parts.push(icon(name));
		for (const [attr, tag] of [
			["heading", "h2"],
			["text", "p"],
		] as const) {
			const value = this.getAttribute(attr);
			if (!value) continue;
			const el = document.createElement(tag);
			el.textContent = value;
			parts.push(el);
		}
		this.#box.replaceChildren(...parts, this.#actions);
	}
}
