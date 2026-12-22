import { afterEach, describe, expect, it } from "vitest";
import { TToast } from "../../src/app/index";

afterEach(() => document.querySelector("t-toast")?.remove());

describe("t-toast", () => {
	it("role status; tone bad is alert", () => {
		TToast.show("Saved");
		const box = () => document.querySelector("t-toast")?.shadowRoot?.querySelector("[part=toast]");
		expect(box()?.getAttribute("role")).toBe("status");
		let undone = false;
		TToast.show("Not saved", {
			tone: "bad",
			action: { label: "Retry", run: () => (undone = true) },
		});
		expect(document.querySelectorAll("t-toast")).toHaveLength(1);
		expect(box()?.getAttribute("role")).toBe("alert");
		box()?.querySelector<HTMLElement>("[part=action]")?.click();
		expect(undone).toBe(true);
		expect(box()?.childElementCount).toBe(0);
	});
});
