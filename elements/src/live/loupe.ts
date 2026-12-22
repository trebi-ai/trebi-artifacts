// The loupe of comment mode: a round box near the pointer that shows the pixels of a picture at
// eight times their size, a cross on the pixel under the pointer, and the x, y of that pixel.
// Its background is the picture itself, so it reads no pixel: the frame has an opaque origin.
import type { ImagePoint } from "../runtime/protocol";

/** The diameter of the loupe, and its distance from the pointer, in screen pixels. */
const SIZE = 96;
const GAP = 12;
/** How much the loupe enlarges the picture. */
const TIMES = 8;

const STYLE = `
:host { position: fixed; z-index: 2147483647; display: none; box-sizing: border-box; border: 2px solid var(--t-foreground, #000); border-radius: 50%; background-repeat: no-repeat; background-color: var(--t-background, #fff); image-rendering: pixelated; pointer-events: none; transform: translate(-50%, -50%); }
:host > i { position: absolute; background: var(--t-foreground, #000); box-shadow: 0 0 0 1px var(--t-background, #fff); }
.v { left: 50%; top: 0; width: 1px; height: 100%; }
.h { top: 50%; left: 0; height: 1px; width: 100%; }
output { position: absolute; left: 50%; top: calc(100% + 4px * var(--k)); transform: translateX(-50%); padding: calc(1px * var(--k)) calc(7px * var(--k)); border-radius: 999px; background: var(--t-foreground, #000); color: var(--t-background, #fff); font: 600 calc(11px * var(--k)) / 1.4 var(--t-font-sans, system-ui); white-space: nowrap; }
`;

export class Loupe {
	readonly #el: HTMLElement;
	readonly #text: HTMLElement;

	constructor(doc: Document) {
		const el = doc.createElement("t-comment-loupe");
		el.setAttribute("data-comment-ui", "");
		el.setAttribute("aria-hidden", "true");
		const root = el.attachShadow({ mode: "open" });
		root.innerHTML = `<style>${STYLE}</style><i class="v"></i><i class="h"></i><output></output>`;
		doc.documentElement.append(el);
		this.#el = el;
		this.#text = root.querySelector("output") as HTMLElement;
	}

	/** Shows the picture around the pixel px. `at` is the pointer, in the coordinates of the viewport. `zoom` is the scale of the frame on the screen: the loupe keeps its size in screen pixels. */
	show(img: HTMLImageElement, at: { x: number; y: number }, px: ImagePoint, zoom: number): void {
		// One screen pixel, in CSS pixels of the frame.
		const k = 1 / zoom;
		const size = SIZE * k;
		const edge = size / 2 + 4 * k;
		const left = Math.max(edge, Math.min(innerWidth - edge, at.x + (SIZE / 2 + GAP) * k));
		const top = Math.max(edge, Math.min(innerHeight - edge, at.y - (SIZE / 2 + GAP) * k));
		const from = (n: number): number => (SIZE / 2 - (n + 0.5) * TIMES) * k;
		this.#el.style.cssText = `display:block;width:${size}px;height:${size}px;left:${left}px;top:${top}px;--k:${k};background-image:url(${JSON.stringify(img.currentSrc)});background-size:${px.natural.w * TIMES * k}px ${px.natural.h * TIMES * k}px;background-position:${from(px.x)}px ${from(px.y)}px`;
		this.#text.textContent = `${px.x}, ${px.y} px`;
	}

	hide(): void {
		this.#el.style.display = "none";
	}
}
