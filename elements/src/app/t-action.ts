import { KitElement, TOUCH } from "./base";
import { icon } from "./icons";

const STYLE = `
:host { display: inline-block; }
[part="control"] { display: inline-flex; align-items: center; justify-content: center; gap: 6px; width: 100%; min-height: 32px; padding: 4px 12px; white-space: nowrap; text-decoration: none; color: var(--t-foreground); background: var(--t-panel); border: 1px solid var(--t-border-strong); border-radius: var(--t-radius); }
a[part="control"]:hover { background: var(--t-accent); }
a[part="control"]:not([href]) { opacity: 0.6; }
:host([variant="primary"]) [part="control"] { background: var(--t-primary); border-color: var(--t-primary); color: var(--t-primary-foreground); font-weight: 600; }
:host([variant="ghost"]) [part="control"] { background: none; border-color: transparent; }
:host([variant="ghost"]) [part="control"]:hover:not(:disabled) { background: var(--t-accent); }
:host([variant="danger"]) [part="control"] { color: var(--t-fail); border-color: var(--t-fail); }
:host([variant="primary"]) [part="control"]:hover:not(:disabled) { filter: brightness(1.08); }
@media ${TOUCH} {
	[part="control"] { min-height: 44px; min-width: 44px; }
}
`;

/** A relative path, a # link, or a web address. Each other value is not a link. */
function isLink(href: string): boolean {
	try {
		return /^https?:$/.test(new URL(href, "https://relative.invalid/").protocol);
	} catch {
		return false;
	}
}

/** A plain action or link. */
export class TAction extends KitElement {
	static observedAttributes = ["href", "icon", "label", "disabled"];

	constructor() {
		super(STYLE);
		this.attributeChangedCallback();
	}

	attributeChangedCallback(): void {
		const href = this.getAttribute("href");
		const disabled = this.hasAttribute("disabled");
		let control: HTMLElement;
		if (href !== null && isLink(href)) {
			const a = document.createElement("a");
			if (disabled) a.setAttribute("aria-disabled", "true");
			else a.href = href;
			control = a;
		} else {
			const b = document.createElement("button");
			b.type = "button";
			b.disabled = disabled;
			control = b;
		}
		control.setAttribute("part", "control");
		const label = this.getAttribute("label");
		if (label) control.setAttribute("aria-label", label);
		const name = this.getAttribute("icon");
		if (name) control.append(icon(name));
		control.append(document.createElement("slot"));
		this.root.querySelector("[part=control]")?.remove();
		this.root.append(control);
	}
}
