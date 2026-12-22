import { PHONE_MAX } from "./sizes";

/** A phone or a touch screen. A part with its own min-height repeats the 44 px rule in it. */
export const TOUCH = `(max-width: ${PHONE_MAX}px), (pointer: coarse)`;

// A touch screen needs 44 px targets, and iOS zooms on an input under 16 px.
export const BASE_STYLE = `
:host { display: block; min-width: 0; color: var(--t-foreground); font-family: var(--t-font-sans); font-size: 14px; }
:host([hidden]), [hidden] { display: none !important; }
*, *::before, *::after { box-sizing: border-box; }
button, input, select, textarea { font: inherit; color: inherit; }
button { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 32px; padding: 4px 12px; cursor: pointer; background: var(--t-panel); border: 1px solid var(--t-border-strong); border-radius: var(--t-radius); }
button:hover:not(:disabled) { background: var(--t-accent); }
button:disabled { cursor: default; opacity: 0.6; }
input, select, textarea { background: var(--t-background); border: 1px solid var(--t-border-strong); border-radius: var(--t-radius); padding: 6px 8px; min-width: 0; }
svg { flex: none; }
:focus-visible { outline: 2px solid var(--t-primary); outline-offset: 2px; }
@media ${TOUCH} {
	button, a, input, select, textarea { min-height: 44px; min-width: 44px; }
	input, select, textarea { font-size: 16px; }
}
`;

/** A part of the app kit: a shadow root with the base style. */
export abstract class KitElement extends HTMLElement {
	protected readonly root: ShadowRoot;

	constructor(style = "") {
		super();
		this.root = this.attachShadow({ mode: "open" });
		const css = document.createElement("style");
		css.textContent = BASE_STYLE + style;
		this.root.append(css);
	}

	/** The value of a JSON attribute. */
	protected json<T>(name: string, fallback: T): T {
		const text = this.getAttribute(name);
		if (text === null) return fallback;
		try {
			return JSON.parse(text) as T;
		} catch {
			throw new Error(`${this.localName}: the ${name} attribute is not valid JSON`);
		}
	}

	/** Sends a bubbling, composed event. False means that a listener canceled it. */
	protected emit<T>(name: string, detail?: T, cancelable = false): boolean {
		return this.dispatchEvent(
			new CustomEvent(name, { detail, cancelable, bubbles: true, composed: true }),
		);
	}
}
