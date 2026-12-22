import { describe, expect, it } from "vitest";
import { sizeClass } from "../../src/app/sizes";

describe("sizeClass", () => {
	it.each([
		[599, "phone"],
		[600, "tablet"],
		[1023, "tablet"],
		[1024, "desktop"],
	])("%i is %s", (width, want) => {
		expect(sizeClass(width)).toBe(want);
	});
});
