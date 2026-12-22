import { page, userEvent } from "@vitest/browser/context";
import { afterEach, describe, expect, it } from "vitest";
import "../../src/app/index";
import type { TSegment } from "../../src/app/t-segment";
import { cleanup, mount } from "../helpers/page";

afterEach(cleanup);

describe("t-segment", () => {
	it("arrows send change; items are 44 px at 390 px", async () => {
		await page.viewport(390, 800);
		const items = JSON.stringify([
			{ value: "list", label: "List" },
			{ value: "board", label: "Board" },
		]);
		const host = mount(`<t-segment label="View" value="list" items='${items}'></t-segment>`);
		const el = host.querySelector("t-segment") as TSegment;
		const buttons = [...(el.shadowRoot?.querySelectorAll("button") ?? [])];
		const changes: string[] = [];
		el.addEventListener("change", (e) => changes.push((e as CustomEvent).detail.value));
		for (const b of buttons) expect(b.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
		expect(buttons.map((b) => b.tabIndex)).toEqual([0, -1]);
		buttons[0]?.focus();
		await userEvent.keyboard("{ArrowRight}");
		await userEvent.keyboard("{ArrowRight}");
		expect(changes).toEqual(["board", "list"]);
		expect(el.value).toBe("list");
		expect(buttons.map((b) => b.getAttribute("aria-checked"))).toEqual(["true", "false"]);
	});
});
