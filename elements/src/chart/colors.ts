import { PALETTE_SIZE } from "./theme";

const pages = new WeakMap<Document, CategoryColors>();

/** The palette index of each category of a page, so that all charts agree. */
export class CategoryColors {
	readonly #index = new Map<string, number>();

	static of(doc: Document): CategoryColors {
		let colors = pages.get(doc);
		if (!colors) {
			colors = new CategoryColors();
			pages.set(doc, colors);
		}
		return colors;
	}

	/** From 0. The first call for a category takes the next index. */
	colorOf(category: string): number {
		let i = this.#index.get(category);
		if (i === undefined) {
			i = this.#index.size % PALETTE_SIZE;
			this.#index.set(category, i);
		}
		return i;
	}
}
