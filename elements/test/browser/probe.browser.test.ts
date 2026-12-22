import { afterEach, describe, expect, it } from "vitest";
import { probe } from "../../src/app/probe";
import { cleanup, mount } from "../helpers/page";

afterEach(cleanup);

const run = async (o = { targets: false, axe: false }) => (await probe(o)).findings;

describe("probe", () => {
	it("a 700 px wide box at 390 px gives overflow", async () => {
		const { page } = await import("@vitest/browser/context");
		await page.viewport(390, 844);
		mount('<div id="wide" style="width: 700px">wide</div>');
		const found = (await run()).filter((f) => f.kind === "overflow");
		expect(found).toHaveLength(1);
		expect(found[0]?.target).toContain("wide");
		await page.viewport(1280, 800);
	});

	it("a 30 px button gives target; a link in a paragraph does not", async () => {
		mount(
			'<button style="width:30px;height:30px">x</button><p>Read <a href="#a">the guide</a> first.</p>',
		);
		const found = (await run({ targets: true, axe: false })).filter((f) => f.kind === "target");
		expect(found.map((f) => f.target)).toEqual([expect.stringMatching(/^button/)]);
	});

	it("a gridcell with no row gives an axe critical finding", async () => {
		mount('<div role="grid" aria-label="Days"><div role="gridcell">1</div></div>');
		const found = await run({ targets: false, axe: true });
		expect(found).toContainEqual(expect.objectContaining({ kind: "axe", impact: "critical" }));
	});

	it("a skipped heading level gives an axe moderate finding", async () => {
		mount("<h1>One</h1><h3>Three</h3>");
		const found = await run({ targets: false, axe: true });
		expect(found).toContainEqual(expect.objectContaining({ kind: "axe", impact: "moderate" }));
	});

	it("a part that stays in loading gives not_ready", async () => {
		mount('<div data-state="loading">x</div>');
		const { findings } = await probe({ targets: false, axe: false, wait: 50 });
		expect(findings.map((f) => f.kind)).toEqual(["not_ready"]);
	});
});
