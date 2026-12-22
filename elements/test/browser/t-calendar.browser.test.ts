import { page, userEvent } from "@vitest/browser/context";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../src/app/index";
import { probe } from "../../src/app/probe";
import type { TCalendar } from "../../src/app/t-calendar";
import { installDefaults } from "../../src/runtime/theme";
import { cleanup, mount, ready, until } from "../helpers/page";
import { RecordsServer, record } from "../helpers/recordsServer";

let server: RecordsServer;
const service = (id: string, kind: string, done_on: string) =>
	record("service", id, { kind, done_on });

beforeEach(async () => {
	await page.viewport(1280, 800);
	server = RecordsServer.start([
		service("rec_0", "Oil", "2026-03-03"),
		service("rec_1", "Tires", "2026-03-10"),
		service("rec_2", "Brakes", "2026-03-10"),
		service("rec_3", "Oil", "2026-07-01"),
	]);
});
afterEach(async () => {
	cleanup();
	server.stop();
	delete document.documentElement.dataset.theme;
	await page.viewport(1280, 800);
});

async function calendar(attrs = ""): Promise<TCalendar> {
	const host = mount(
		`<t-calendar records="service" date-field="done_on" title-field="kind" month="2026-03" today="2026-03-03" ${attrs}></t-calendar>`,
	);
	host.style.cssText = "width: 100%; box-sizing: border-box; padding: 16px;";
	const el = host.querySelector("t-calendar") as TCalendar;
	await ready(el);
	return el;
}
const all = (el: Element, sel: string) => [
	...(el.shadowRoot?.querySelectorAll<HTMLElement>(sel) ?? []),
];
const cell = (el: Element, date: string) => all(el, `td[data-date="${date}"]`)[0] as HTMLElement;
const focused = (el: Element) => (el.shadowRoot?.activeElement as HTMLElement | null)?.dataset.date;
const events = (el: Element, name: string) => {
	const seen: unknown[] = [];
	el.addEventListener(name, (e) => seen.push((e as CustomEvent).detail));
	return seen;
};

describe("t-calendar", () => {
	it("the grid has 1 header row and 6 week rows of 7 gridcells", async () => {
		const el = await calendar();
		const rows = all(el, "[role=grid] [role=row]");
		expect(rows).toHaveLength(7);
		expect(rows[0]?.querySelectorAll("[role=columnheader]")).toHaveLength(7);
		expect(rows[0]?.querySelector("th")?.getAttribute("abbr")).toMatch(/Monday/);
		for (const row of rows.slice(1))
			expect(row.querySelectorAll("[role=gridcell]")).toHaveLength(7);
	});

	it("each day cell has a name with the weekday, the date, and the count", async () => {
		const el = await calendar();
		for (const td of all(el, "td"))
			expect(td.getAttribute("aria-label")).toMatch(/day.*\d{4}, \d+ items?$/);
		const name = cell(el, "2026-03-10").getAttribute("aria-label") as string;
		for (const word of ["Tuesday", "10", "March", "2026", ", 2 items"])
			expect(name).toContain(word);
		expect(cell(el, "2026-03-03").getAttribute("aria-current")).toBe("date");
		expect(all(el, 'td[tabindex="0"]')).toHaveLength(1);
	});

	it("Arrow Right moves the focus one day; Page Down shows the next month and sends month", async () => {
		const el = await calendar();
		const months = events(el, "month");
		cell(el, "2026-03-03").focus();
		await userEvent.keyboard("{ArrowRight}");
		expect(focused(el)).toBe("2026-03-04");
		await userEvent.keyboard("{PageDown}");
		expect(focused(el)).toBe("2026-04-04");
		expect(el.month).toBe("2026-04");
		expect(months).toEqual([{ month: "2026-04" }]);
	});

	it("Enter on a day with one item sends open; with two items it sends day", async () => {
		const el = await calendar();
		const opened = events(el, "open");
		const days = events(el, "day");
		cell(el, "2026-03-03").focus();
		await userEvent.keyboard("{Enter}");
		expect(opened).toMatchObject([{ id: "rec_0", row: { kind: "Oil" } }]);
		cell(el, "2026-03-10").focus();
		await userEvent.keyboard("{Enter}");
		expect(days).toEqual([{ date: "2026-03-10" }]);
		expect(opened).toHaveLength(1);
		expect(el.shadowRoot?.activeElement?.getAttribute("part")).toBe("item");
	});

	it("mode auto shows the agenda at 390 px and the grid at 820 px", async () => {
		await page.viewport(390, 844);
		const el = await calendar();
		expect(all(el, "[part=grid]")).toHaveLength(0);
		expect(all(el, "[part=agenda-day]")).toHaveLength(2);
		await page.viewport(820, 1180);
		await until(() => all(el, "[part=grid]").length === 1);
	});

	it("the query asks only the shown range", async () => {
		await calendar();
		expect(server.lists.at(-1)?.getAll("where")).toEqual([
			"done_on:gte:2026-02-23",
			"done_on:lt:2026-04-06",
		]);
	});

	it("axe has no serious or critical violation in dark and light at 390, 820, and 1280 px", async () => {
		installDefaults(document);
		const el = await calendar();
		for (const width of [390, 820, 1280]) {
			await page.viewport(width, 900);
			await until(() => all(el, "[part=grid]").length === (width > 600 ? 1 : 0));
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
