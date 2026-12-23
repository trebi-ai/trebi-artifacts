import { page } from "@vitest/browser/context";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../src/app/index";
import { probe } from "../../src/app/probe";
import { installDefaults } from "../../src/runtime/theme";
import { cleanup, mount, ready, until } from "../helpers/page";
import { RecordsServer, record } from "../helpers/recordsServer";

let server: RecordsServer;
beforeEach(() => {
	server = RecordsServer.start([
		record("service", "rec_0", { kind: "Oil", note: "First" }),
		record("service", "rec_1", { kind: "Tires", note: "Second" }),
	]);
});
afterEach(async () => {
	cleanup();
	server.stop();
	document.querySelector("t-toast")?.remove();
	delete document.documentElement.dataset.theme;
	await page.viewport(1280, 800);
});

async function board(): Promise<HTMLElement> {
	const host = mount(
		'<t-board records="service" column-field="kind" title-field="note"></t-board>',
	);
	host.style.cssText = "width: 100%; box-sizing: border-box; padding: 16px;";
	const el = host.querySelector("t-board") as HTMLElement;
	await ready(el);
	return el;
}
const all = (el: Element, sel: string) => [
	...(el.shadowRoot?.querySelectorAll<HTMLElement>(sel) ?? []),
];
const columns = (el: Element) =>
	all(el, "[part=column]").map((c) => [
		c.dataset.column,
		[...c.querySelectorAll("[data-card]")].map((x) => (x as HTMLElement).dataset.card),
	]);
const start = [
	["Oil", ["rec_0"]],
	["Tires", ["rec_1"]],
	["Brakes", []],
];
function moveTo(el: Element, card: string, column: string): void {
	(all(el, `[data-card="${card}"] [part=move]`)[0] as HTMLElement).click();
	all(el, "button")
		.find((b) => b.textContent === column && (b.closest("[popover]") || b.closest("t-sheet")))
		?.click();
}

describe("t-board", () => {
	it("columns come from the choice options", async () => {
		const el = await board();
		expect(columns(el)).toEqual(start);
		expect(all(el, "[part=count]").map((c) => c.textContent)).toEqual(["1", "1", "0"]);
	});

	it("a record with no value or an unknown value stays on the board", async () => {
		server.items.service?.push(
			record("service", "rec_2", { note: "Third" }),
			record("service", "rec_3", { kind: "Wash", note: "Fourth" }),
		);
		const el = await board();
		expect(columns(el).at(-1)).toEqual(["", ["rec_2", "rec_3"]]);
		expect(all(el, "[part=column-heading]").at(-1)?.textContent).toContain("Not set");
		(all(el, '[data-card="rec_2"] [part=move]')[0] as HTMLElement).click();
		const offered = all(el, "button")
			.filter((b) => b.closest("[popover]") || b.closest("t-sheet"))
			.map((b) => b.textContent);
		expect(offered).toEqual(["Oil", "Tires", "Brakes"]);
	});

	it("Move to… on a card changes the record and announces the move", async () => {
		const el = await board();
		const moved = new Promise<CustomEvent>((done) =>
			el.addEventListener("moved", (e) => done(e as CustomEvent), { once: true }),
		);
		moveTo(el, "rec_0", "Brakes");
		expect((await moved).detail.row).toMatchObject({ id: "rec_0", kind: "Brakes", revision: 2 });
		expect(server.writes).toMatchObject([
			{ method: "PATCH", id: "rec_0", body: { fields: { kind: "Brakes" }, if_revision: 1 } },
		]);
		expect(columns(el)[2]).toEqual(["Brakes", ["rec_0"]]);
		expect(el.shadowRoot?.querySelector("[aria-live]")?.textContent).toBe("Moved First to Brakes");
	});

	it("a failed change puts the card back and shows the daemon text", async () => {
		const el = await board();
		server.refuse = {
			status: 412,
			body: { error: { code: "conflict", message: "the record has a newer revision" } },
		};
		moveTo(el, "rec_0", "Brakes");
		await until(() =>
			document
				.querySelector("t-toast")
				?.shadowRoot?.textContent?.includes("the record has a newer revision"),
		);
		expect(columns(el)).toEqual(start);
	});

	it("a cancel of move stops the write", async () => {
		const el = await board();
		let detail: unknown;
		el.addEventListener("move", (e) => {
			detail = (e as CustomEvent).detail;
			e.preventDefault();
		});
		moveTo(el, "rec_0", "Brakes");
		expect(detail).toEqual({ id: "rec_0", from: "Oil", to: "Brakes" });
		expect(server.writes).toEqual([]);
		expect(columns(el)).toEqual(start);
	});

	it("the page has no horizontal scroll at 390 px", async () => {
		await page.viewport(390, 844);
		const el = await board();
		const root = document.documentElement;
		expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
		const scroller = all(el, "[part=board]")[0] as HTMLElement;
		expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth);
		moveTo(el, "rec_0", "Brakes");
		await until(() => server.writes.length === 1);
	});

	it("axe has no serious or critical violation in dark and light at 390, 820, and 1280 px", async () => {
		installDefaults(document);
		await board();
		for (const width of [390, 820, 1280]) {
			await page.viewport(width, 900);
			for (const theme of ["dark", "light"]) {
				document.documentElement.dataset.theme = theme;
				document.body.style.background = "var(--t-background)";
				const { findings } = await probe({ targets: false, axe: true });
				expect(
					findings
						.filter((f) => f.impact === "serious" || f.impact === "critical")
						.map((f) => `${theme} ${width} ${f.rule} ${f.target}`),
				).toEqual([]);
			}
		}
	});
});
