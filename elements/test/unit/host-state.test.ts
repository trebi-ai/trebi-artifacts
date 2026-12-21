import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
	applyState,
	chipFor,
	type HostState,
	iconFor,
	markFor,
	timelineTitle,
	titleFor,
} from "../../src/host/state";

const icons = path.resolve(import.meta.dirname, "../../../contract/host-icons");
const file = (state: string) => readFileSync(path.join(icons, `${state}.svg`), "utf8").trim();

/** A stand-in for the three nodes of host.html that the state changes. There is no DOM in node. */
function page() {
	const node = () => {
		const classes = new Set<string>();
		const attrs = new Map<string, string>();
		return {
			textContent: "",
			hidden: true,
			classes,
			attrs,
			classList: {
				toggle: (name: string, on: boolean) => (on ? classes.add(name) : classes.delete(name)),
			},
			setAttribute: (name: string, value: string) => void attrs.set(name, value),
		};
	};
	const chip = node();
	const icon = node();
	const doc = {
		title: "",
		getElementById: (id: string) => (id === "chip" ? chip : id === "icon" ? icon : null),
	};
	return { doc: doc as unknown as Document, chip, icon };
}

describe("the state of the host page", () => {
	it("titleFor gives the state in words for a draft, and no prefix for a saved version", () => {
		expect(titleFor("live", "Pricing page")).toBe("Live · Pricing page");
		expect(titleFor("waiting", "Onboarding")).toBe("Waiting · Onboarding");
		expect(titleFor("saved", "Pricing page")).toBe("Pricing page");
	});

	it("chipFor gives the version, or Live draft", () => {
		expect(chipFor("saved", 2, 2)).toBe("v2 · latest");
		expect(chipFor("saved", 4, 6)).toBe("v4 of 6");
		expect(chipFor("saved", 3, 0)).toBe("v3");
		expect(chipFor("saved", 0, 0)).toBe("");
		expect(chipFor("live", 7, 0)).toBe("Live draft");
		expect(chipFor("waiting", 0, 0)).toBe("Live draft");
	});

	it("markFor gives the SVG of the contract for each state, and the saved mark for an unknown state", () => {
		for (const state of ["saved", "live", "waiting"] as HostState[]) {
			const url = markFor(state);
			expect(url.startsWith("data:image/svg+xml,")).toBe(true);
			expect(decodeURIComponent(url.slice("data:image/svg+xml,".length))).toBe(file(state));
		}
		expect(markFor("later")).toBe(markFor("saved"));
	});

	it("iconFor uses the icon of the artifact when it is a data URL of an image", () => {
		expect(iconFor({ state: "live" })).toEqual({ href: markFor("live"), type: "image/svg+xml" });
		expect(iconFor({ state: "saved", icon: "data:image/png;base64,AAAA" })).toEqual({
			href: "data:image/png;base64,AAAA",
			type: "image/png",
		});
		expect(iconFor({ state: "saved", icon: "https://example.com/logo.png" })).toEqual({
			href: markFor("saved"),
			type: "image/svg+xml",
		});
	});

	it("applyState sets the title, the chip, and the icon", () => {
		const p = page();
		applyState(p.doc, { state: "waiting", title: "Onboarding", n: 3, of: 0 });
		expect(p.doc.title).toBe("Waiting · Onboarding");
		expect(p.chip.textContent).toBe("Live draft");
		expect(p.chip.hidden).toBe(false);
		expect(p.chip.classes.has("live")).toBe(true);
		expect(p.icon.attrs.get("href")).toBe(markFor("waiting"));
		// With an icon, the link uses it and the title keeps the prefix.
		applyState(p.doc, {
			state: "live",
			title: "Pricing page",
			n: 1,
			of: 1,
			icon: "data:image/png;base64,AAAA",
		});
		expect(p.doc.title).toBe("Live · Pricing page");
		expect(p.icon.attrs.get("href")).toBe("data:image/png;base64,AAAA");
		expect(p.icon.attrs.get("type")).toBe("image/png");
		applyState(p.doc, { state: "saved", title: "Pricing page", n: 2, of: 2 });
		expect(p.doc.title).toBe("Pricing page");
		expect(p.chip.textContent).toBe("v2 · latest");
		expect(p.chip.classes.has("live")).toBe(false);
		expect(p.icon.attrs.get("type")).toBe("image/svg+xml");
		// A version that is not known hides the chip.
		applyState(p.doc, { state: "saved", title: "Pricing page", n: 0, of: 0 });
		expect(p.chip.hidden).toBe(true);
	});

	it("applyState keeps the chip hidden with a timeline, and the title says that the page is in progress", () => {
		const p = page();
		applyState(p.doc, { state: "live", title: "Pricing page", n: 2, of: 4, timeline: true });
		expect(p.doc.title).toBe("In progress · Pricing page");
		expect(p.chip.hidden).toBe(true);
		expect(p.chip.classes.has("live")).toBe(false);
		expect(p.icon.attrs.get("href")).toBe(markFor("live"));
		// A saved version has no prefix, and the chip stays hidden.
		applyState(p.doc, { state: "saved", title: "Pricing page", n: 2, of: 4, timeline: true });
		expect(p.doc.title).toBe("Pricing page");
		expect(p.chip.hidden).toBe(true);
		expect(p.chip.textContent).toBe("");
		expect(p.icon.attrs.get("href")).toBe(markFor("saved"));
		// A waiting draft with a timeline has no prefix: its state comes from the timeline.
		applyState(p.doc, { state: "waiting", title: "Pricing page", n: 0, of: 0, timeline: true });
		expect(p.doc.title).toBe("Pricing page");
		expect(p.chip.hidden).toBe(true);
		expect(timelineTitle(true, "Pricing page")).toBe("In progress · Pricing page");
		expect(timelineTitle(false, "Pricing page")).toBe("Pricing page");
	});
});
