import { page, userEvent } from "@vitest/browser/context";
import { afterEach, describe, expect, it } from "vitest";
import "../../src/app/index";
import type { TSheet } from "../../src/app/t-sheet";
import { cleanup, mount, until } from "../helpers/page";

afterEach(cleanup);

function parts() {
	const host = mount(`<button>Open</button><t-sheet heading="Add a car">Body</t-sheet>`);
	const sheet = host.querySelector("t-sheet") as TSheet;
	const opener = host.querySelector("button") as HTMLButtonElement;
	const dialog = sheet.shadowRoot?.querySelector("dialog") as HTMLDialogElement;
	return { sheet, opener, dialog };
}

describe("t-sheet", () => {
	it("bottom sheet below 600 px, dialog above", async () => {
		await page.viewport(390, 800);
		const { sheet, dialog } = parts();
		sheet.show();
		const phone = dialog.getBoundingClientRect();
		expect([phone.left, phone.width, phone.bottom]).toEqual([0, 390, 800]);
		await page.viewport(820, 1000);
		const wide = dialog.getBoundingClientRect();
		expect(wide.width).toBe(480);
		expect(wide.left).toBe(170);
		expect(wide.bottom).toBeLessThan(1000);
		sheet.close();
	});

	it("Escape closes and returns the focus to the opener", async () => {
		const { sheet, opener, dialog } = parts();
		const reasons: string[] = [];
		sheet.addEventListener("close", (e) => reasons.push((e as CustomEvent).detail?.reason));
		opener.focus();
		sheet.show();
		expect(dialog.open).toBe(true);
		await userEvent.keyboard("{Escape}");
		await until(() => !sheet.open);
		expect(dialog.open).toBe(false);
		expect(document.activeElement).toBe(opener);
		expect(reasons).toEqual(["escape"]);
	});
});
