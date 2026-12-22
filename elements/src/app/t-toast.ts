import { TONES, type Tone } from "@trebi/elements";
import { KitElement } from "./base";
import { icon } from "./icons";
import { PHONE_MAX, TABS_HEIGHT } from "./sizes";

export type ToastOptions = {
	tone?: Tone;
	action?: { label: string; run: () => void };
	duration?: number;
};

const ICON: Record<Tone, string> = {
	good: "circle-check",
	warn: "warning",
	bad: "circle-x",
	info: "info",
	neutral: "info",
};

const STYLE = `
:host { position: fixed; z-index: 100; left: 16px; right: 16px; bottom: calc(16px + env(safe-area-inset-bottom)); display: flex; justify-content: flex-end; pointer-events: none; }
[part="toast"]:empty { display: none; }
[part="toast"]:not(:empty) { display: flex; }
[part="toast"] { align-items: center; gap: 12px; max-width: 420px; min-height: 44px; padding: 8px 8px 8px 12px; background: var(--t-panel); border: 1px solid var(--t-border-strong); border-radius: var(--t-radius); box-shadow: var(--t-overlay-shadow); pointer-events: auto; }
svg { color: var(--tone); }
span { min-width: 0; padding-right: 4px; overflow-wrap: anywhere; }
[part="action"] { color: var(--t-primary); font-weight: 600; white-space: nowrap; }
@media (max-width: ${PHONE_MAX}px) {
	:host { justify-content: center; bottom: calc(${TABS_HEIGHT + 12}px + env(safe-area-inset-bottom)); }
}
`;

/** One short message at a time. A new message replaces the one before. */
export class TToast extends KitElement {
	readonly #box = document.createElement("div");
	#timer = 0;

	static show(text: string, o: ToastOptions = {}): void {
		let el = document.querySelector<TToast>("t-toast");
		if (!el) {
			el = document.createElement("t-toast") as TToast;
			document.body.append(el);
		}
		el.#say(text, o);
	}

	constructor() {
		super(STYLE);
		this.#box.setAttribute("part", "toast");
		this.root.append(this.#box);
	}

	#say(text: string, { tone = "neutral", action, duration }: ToastOptions): void {
		clearTimeout(this.#timer);
		this.#box.setAttribute("role", tone === "bad" ? "alert" : "status");
		this.#box.style.setProperty("--tone", `var(${TONES[tone]})`);
		const message = document.createElement("span");
		message.textContent = text;
		this.#box.replaceChildren(icon(ICON[tone]), message);
		if (action) {
			const button = document.createElement("button");
			button.type = "button";
			button.setAttribute("part", "action");
			button.textContent = action.label;
			button.addEventListener("click", () => {
				this.#clear();
				action.run();
			});
			this.#box.append(button);
		}
		this.#timer = window.setTimeout(() => this.#clear(), duration ?? (action ? 8000 : 4000));
	}

	#clear(): void {
		clearTimeout(this.#timer);
		this.#box.replaceChildren();
	}
}
