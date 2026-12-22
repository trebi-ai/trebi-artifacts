import { page } from "@vitest/browser/context";
import { afterEach, describe, expect, it } from "vitest";
import "../../src/app/index";
import { cleanup, mount } from "../helpers/page";

afterEach(cleanup);

describe("t-action", () => {
	it("a javascript: href makes a button; an icon-only action is named by label", async () => {
		await page.viewport(390, 800);
		const host = mount(
			`<t-action href="javascript:alert(1)">Run</t-action><t-action href="#/due">Due</t-action><t-action icon="plus" label="Add a car"></t-action>`,
		);
		const controls = [...host.querySelectorAll("t-action")].map(
			(a) => a.shadowRoot?.querySelector("[part=control]") as HTMLElement,
		);
		expect(controls.map((c) => c.localName)).toEqual(["button", "a", "button"]);
		expect(controls[0]?.hasAttribute("href")).toBe(false);
		expect(controls[2]?.getAttribute("aria-label")).toBe("Add a car");
		for (const c of controls) expect(c.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
	});
});
