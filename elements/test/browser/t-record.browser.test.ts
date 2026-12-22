import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../src/app/index";
import { cleanup, mount, once } from "../helpers/page";
import { RecordsServer, record } from "../helpers/recordsServer";

let server: RecordsServer;
beforeEach(() => {
	server = RecordsServer.start([
		record("car", "rec_car", { name: "Blue Gol" }),
		record("thing", "rec_1", {
			text: "Pump",
			amount: 12,
			price: 320,
			day: "2026-12-20",
			took: 5400,
			done: true,
			car: "rec_car",
			labels: ["a", "b"],
			every: "FREQ=WEEKLY",
			paper: "files/a/bill.pdf",
			photo: "files/thing/pump.jpg",
		}),
	]);
});
afterEach(() => {
	cleanup();
	server.stop();
});

describe("t-record", () => {
	it("formats each field type; an unknown id sends missing", async () => {
		const host = mount('<t-record records="thing" record-id="rec_1"></t-record>');
		const el = host.querySelector("t-record") as HTMLElement;
		// The image has no file here, so read it before its error.
		await once(el, "load");
		expect(el.shadowRoot?.querySelector("img")?.getAttribute("src")).toBe(
			"_trebi/files/files/thing/pump.jpg?thumb=256",
		);
		el.shadowRoot?.querySelector<HTMLButtonElement>("button.thumb")?.click();
		const sheet = document.querySelector("t-sheet[open]") as HTMLElement;
		expect(sheet.querySelector("img")?.getAttribute("src")).toBe(
			"_trebi/files/files/thing/pump.jpg?thumb=1024",
		);
		sheet.shadowRoot?.querySelector<HTMLButtonElement>("[part=close]")?.click();
		expect(document.querySelector("t-sheet")).toBeNull();
		const values = [...(el.shadowRoot?.querySelectorAll("[part=value]") ?? [])].map((v) =>
			v.textContent?.replace(/\u00a0/g, " "),
		);
		for (const want of [
			"Pump",
			"12 km",
			"1 h 30 min",
			"Yes",
			"Blue Gol",
			"a, b",
			"Every week",
			"bill.pdf",
			"—",
		])
			expect(values).toContain(want);
		expect(values.some((v) => v?.includes("320"))).toBe(true);
		expect(el.shadowRoot?.querySelector("a")?.getAttribute("href")).toBe("#/car/rec_car");
		const missing = once(el, "missing");
		el.setAttribute("record-id", "rec_none");
		await missing;
		expect(el.getAttribute("data-state")).toBe("empty");
	});
});
