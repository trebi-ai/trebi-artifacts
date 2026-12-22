import { KitElement } from "./base";
import { icon } from "./icons";
import { PHONE_MAX } from "./sizes";

export type CloseReason = "button" | "escape" | "backdrop" | "api";

// The scrim is the one color with no token: it darkens both themes.
const STYLE = `
:host { display: contents; }
dialog { flex-direction: column; width: min(480px, calc(100% - 32px)); max-width: none; max-height: min(85dvh, 100% - 32px); padding: 0; color: var(--t-foreground); background: var(--t-panel); border: 1px solid var(--t-border-strong); border-radius: 12px; box-shadow: var(--t-overlay-shadow); }
dialog[open] { display: flex; }
dialog::backdrop { background: rgb(0 0 0 / 0.5); }
:host([size="full"]) dialog { height: 100%; }
[part="header"] { display: flex; align-items: center; gap: 8px; padding: 8px 8px 8px 16px; border-bottom: 1px solid var(--t-border); }
h2 { flex: 1; min-width: 0; margin: 0; font-size: 15px; font-weight: 600; overflow-wrap: anywhere; }
[part="header"] button { border: 0; background: none; padding: 0; min-width: 44px; }
[part="body"] { flex: 1; min-height: 0; overflow: auto; padding: 16px; overscroll-behavior: contain; }
[part="footer"] { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; padding: 12px 16px; border-top: 1px solid var(--t-border); }
@media (max-width: ${PHONE_MAX}px) {
	dialog { width: 100%; max-height: 92dvh; margin: auto 0 0; border-width: 1px 0 0; border-radius: 12px 12px 0 0; padding-bottom: env(safe-area-inset-bottom); }
	:host([size="full"]) dialog { height: 92dvh; }
}
`;

const focused = (): HTMLElement | null => {
	let el = document.activeElement;
	while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
	return el as HTMLElement | null;
};

/** A bottom sheet on a phone, and a centered dialog on a wider screen. */
export class TSheet extends KitElement {
	static observedAttributes = ["open", "heading"];
	readonly #dialog = document.createElement("dialog");
	readonly #heading = document.createElement("h2");
	#opener: HTMLElement | null = null;

	constructor() {
		super(STYLE);
		// A div: a header in a dialog is a second banner landmark.
		const header = document.createElement("div");
		const close = document.createElement("button");
		const body = document.createElement("div");
		const footer = document.createElement("div");
		const slot = document.createElement("slot");
		this.#dialog.setAttribute("part", "dialog");
		this.#dialog.setAttribute("aria-labelledby", "heading");
		this.#heading.id = "heading";
		header.setAttribute("part", "header");
		close.setAttribute("part", "close");
		close.type = "button";
		close.setAttribute("aria-label", "Close");
		close.append(icon("x"));
		header.append(this.#heading, close);
		body.setAttribute("part", "body");
		body.append(document.createElement("slot"));
		footer.setAttribute("part", "footer");
		footer.hidden = true;
		slot.name = "footer";
		slot.addEventListener("slotchange", () => {
			footer.hidden = slot.assignedElements().length === 0;
		});
		footer.append(slot);
		this.#dialog.append(header, body, footer);
		this.root.append(this.#dialog);

		close.addEventListener("click", () => this.close("button"));
		this.#dialog.addEventListener("cancel", (e) => {
			// A form in the sheet also sends cancel. The page decides what that does.
			if (e.target !== this.#dialog) return;
			e.preventDefault();
			this.close("escape");
		});
		// A browser can close the dialog without a cancel event that it obeys.
		this.#dialog.addEventListener("close", () => {
			if (this.isConnected && !this.#dialog.open) this.close("escape");
		});
		// A drag that ends outside is not a click on the backdrop.
		let down: EventTarget | null = null;
		this.#dialog.addEventListener("pointerdown", (e) => {
			down = e.target;
		});
		this.#dialog.addEventListener("click", (e) => {
			if (e.target === this.#dialog && down === this.#dialog) this.close("backdrop");
		});
	}

	get open(): boolean {
		return this.hasAttribute("open");
	}

	set open(value: boolean) {
		if (value) this.show();
		else this.close();
	}

	show(opener?: HTMLElement): void {
		if (!this.#dialog.open) this.#opener = opener ?? focused();
		this.toggleAttribute("open", true);
		this.#sync();
	}

	close(reason: CloseReason = "api"): void {
		if (!this.open) return;
		this.removeAttribute("open");
		this.#sync();
		this.emit("close", { reason });
	}

	connectedCallback(): void {
		this.#sync();
	}

	disconnectedCallback(): void {
		this.#dialog.close();
	}

	attributeChangedCallback(name: string): void {
		if (name === "heading") this.#heading.textContent = this.getAttribute("heading");
		else this.#sync();
	}

	#sync(): void {
		if (!this.isConnected || this.open === this.#dialog.open) return;
		if (this.open) {
			this.#opener ??= focused();
			this.#dialog.showModal();
		} else {
			this.#dialog.close();
			this.#opener?.focus();
			this.#opener = null;
		}
	}
}
