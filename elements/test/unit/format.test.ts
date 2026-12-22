import { describe, expect, it } from "vitest";
import { fieldText } from "../../src/app/format";

const f = (type: string, more: { unit?: string; currency?: string } = {}) => ({
	name: "x",
	label: "",
	type,
	required: false,
	...more,
});

describe("fieldText", () => {
	it.each([
		["money", 320, f("money", { currency: "BRL" }), "R$ 320,00"],
		["a number with a unit", 45200, f("number", { unit: "km" }), "45.200 km"],
		["a duration", 5400, f("duration"), "1 h 30 min"],
		["yes", true, f("yes_no"), "Yes"],
		["no", false, f("yes_no"), "No"],
		["tags", ["a", "b"], f("tags"), "a, b"],
		["a repeat rule", "FREQ=MONTHLY;INTERVAL=6", f("repeat"), "Every 6 months"],
		["an empty value", null, f("text"), "—"],
		["a date in UTC", "2026-12-20", f("date"), "20 de dez. de 2026"],
	])("formats %s", (_name, value, field, want) => {
		expect(fieldText(value, field, "pt-BR").replace(/\u00a0/g, " ")).toBe(want);
	});
});
