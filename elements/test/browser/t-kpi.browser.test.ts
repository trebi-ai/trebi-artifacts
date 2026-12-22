import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DataRegistry } from "../../src/data/registry";
import { installDefaults } from "../../src/runtime/theme";
import "../../src/index";
import { cleanup, mount, ready, rowsReader, textOf, until } from "../helpers/page";
import { RecordsServer, record } from "../helpers/recordsServer";

beforeEach(() => installDefaults());
afterEach(cleanup);

/** The computed text color of the pill of a tone token, as the browser writes it. */
function pillColor(token: string): string {
	const probe = mount(
		`<span style="color: color-mix(in oklch, var(${token}) 70%, var(--t-foreground))"></span>`,
	).querySelector("span") as HTMLElement;
	return getComputedStyle(probe).color;
}

function tokenColor(token: string): string {
	const probe = mount(`<span style="color: var(${token})"></span>`).querySelector(
		"span",
	) as HTMLElement;
	return getComputedStyle(probe).color;
}

const figureOf = (el: Element) => el.shadowRoot?.querySelector("[part=value]")?.textContent;

const columns = [
	{ name: "amount", type: "float64" },
	{ name: "closed", type: "date" },
];

describe("t-kpi", () => {
	it("value-of newest is the old behavior: the newest month and its change", async () => {
		DataRegistry.install(
			document,
			rowsReader(columns, [
				{ amount: 600000, closed: "2026-10-04" },
				{ amount: 550000, closed: "2026-10-20" },
				{ amount: 740000, closed: "2026-11-03" },
				{ amount: 500000, closed: "2026-11-21" },
			]),
		);
		const host = mount(
			`<t-kpi data="deals" value="sum(amount)" format="money" trend="closed:month" label="Won"></t-kpi>`,
		);
		const kpi = host.querySelector("t-kpi") as HTMLElement;
		await ready(kpi);
		const text = textOf(kpi);
		expect(text).toContain("$1.24M");
		expect(text).toContain("▲ 8% from the month before");
		expect(kpi.shadowRoot?.querySelector("svg polyline")).not.toBeNull();
	});

	it("records with value-of total gives the sum of the range and keeps the sparkline", async () => {
		const server = RecordsServer.start(
			[
				["a", "2026-10-02", 100],
				["b", "2026-11-05", 70],
				["c", "2025-01-01", 999],
			].map(([id, done_on, cost]) => record("service", String(id), { kind: "Oil", done_on, cost })),
		);
		// The stand-in filters by eq and in only.
		const where = JSON.stringify({ done_on: ["2026-10-02", "2026-11-05"] });
		try {
			const host = mount(
				`<t-kpi records="service" value="sum(cost)" value-of="total" trend="done_on:month" where='${where}'></t-kpi>`,
			);
			const kpi = host.querySelector("t-kpi") as HTMLElement;
			await ready(kpi);
			expect(figureOf(kpi)).toBe("170");
			expect(kpi.shadowRoot?.querySelector("[part=spark] polyline")).not.toBeNull();
			expect(kpi.shadowRoot?.querySelector("[part=change]")).toBeNull();

			kpi.setAttribute("value-of", "newest");
			await until(() => figureOf(kpi) === "70");
			expect(textOf(kpi)).toContain("from the month before");
		} finally {
			server.stop();
		}
	});

	it("where filters a dataset", async () => {
		DataRegistry.install(
			document,
			rowsReader(columns, [
				{ amount: 5, closed: "2026-10-04" },
				{ amount: 7, closed: "2026-11-04" },
			]),
		);
		const host = mount(
			`<t-kpi data="deals" value="sum(amount)" where='{"closed":{"gte":"2026-11-01"}}'></t-kpi>`,
		);
		const kpi = host.querySelector("t-kpi") as HTMLElement;
		await ready(kpi);
		expect(figureOf(kpi)).toBe("7");
	});

	it("shows one number with no trend", async () => {
		DataRegistry.install(document, rowsReader(columns, [{ amount: 5, closed: "2026-10-04" }]));
		const host = mount(`<t-kpi data="deals" value="count()"></t-kpi>`);
		const kpi = host.querySelector("t-kpi") as HTMLElement;
		await ready(kpi);
		expect(textOf(kpi)).toContain("1");
		expect(kpi.shadowRoot?.querySelector("[part=change]")).toBeNull();
	});

	it("shows a literal value with delta and tone", async () => {
		const reader = rowsReader(columns, []);
		DataRegistry.install(document, reader);
		const host = mount(`<t-kpi label="Cars" delta="+3" tone="good">12</t-kpi>`);
		const kpi = host.querySelector("t-kpi") as HTMLElement & { snapshot(): Promise<unknown> };
		await ready(kpi);
		expect(kpi.shadowRoot?.querySelector("[part=value]")?.textContent).toBe("12");
		expect(kpi.shadowRoot?.querySelector("[part=label]")?.textContent).toBe("Cars");
		const change = kpi.shadowRoot?.querySelector("[part=change]") as HTMLElement;
		expect(change.textContent).toBe("+3");
		expect(getComputedStyle(change).color).toBe(pillColor("--t-ok"));
		expect(reader.reads).toHaveLength(0);
		expect(await kpi.snapshot()).toMatchObject({ png: expect.any(String) });
	});

	it("a minus delta with no tone is bad", async () => {
		for (const delta of ["-2", "−2"]) {
			const host = mount(`<t-kpi label="Deals" delta="${delta}">7</t-kpi>`);
			const kpi = host.querySelector("t-kpi") as HTMLElement;
			await ready(kpi);
			const change = kpi.shadowRoot?.querySelector("[part=change]") as HTMLElement;
			expect(getComputedStyle(change).color).toBe(pillColor("--t-fail"));
		}
	});

	it("the tone wins over the sign of delta", async () => {
		const host = mount(`<t-kpi delta="+5 days" tone="bad">9</t-kpi>`);
		const kpi = host.querySelector("t-kpi") as HTMLElement;
		await ready(kpi);
		const change = kpi.shadowRoot?.querySelector("[part=change]") as HTMLElement;
		expect(getComputedStyle(change).color).toBe(pillColor("--t-fail"));
	});

	it("shows the unit, the tone pill, and a spark with a gap", async () => {
		const host = mount(
			`<t-kpi label="Resting HR" unit="bpm" delta="steady" tone="warn" spark="[63,64,null,65]" color="6">64</t-kpi>`,
		);
		const kpi = host.querySelector("t-kpi") as HTMLElement;
		await ready(kpi);
		const root = kpi.shadowRoot as ShadowRoot;
		expect(root.querySelector("[part=value]")?.textContent).toBe("64");
		expect(root.querySelector("[part=unit]")?.textContent).toBe("bpm");
		const change = root.querySelector("[part=change]") as HTMLElement;
		expect(getComputedStyle(change).color).toBe(pillColor("--t-wait"));
		expect(getComputedStyle(change).backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
		const lines = root.querySelectorAll("[part=spark] polyline");
		expect(lines).toHaveLength(2);
		expect(getComputedStyle(lines[0] as Element).stroke).toBe(tokenColor("--t-chart-6"));
	});

	it("shows the error state for a bad spark", async () => {
		const host = mount(`<t-kpi spark="{">5</t-kpi>`);
		const kpi = host.querySelector("t-kpi") as HTMLElement;
		await ready(kpi, "error");
		expect(textOf(kpi)).toContain("The spark attribute is a JSON list of numbers");
	});

	it("asks for data when there is no data and no text", async () => {
		const host = mount(`<t-kpi label="Cars" delta="+3"></t-kpi>`);
		const kpi = host.querySelector("t-kpi") as HTMLElement;
		await ready(kpi, "error");
		expect(textOf(kpi)).toContain("Set the data attribute");
	});

	it("shows the text of a read error", async () => {
		DataRegistry.install(document, {
			index: () => Promise.reject(new Error("x")),
			read: () => Promise.reject(new Error("The dataset deals is gone")),
		});
		const host = mount(`<t-kpi data="deals" value="count()"></t-kpi>`);
		const kpi = host.querySelector("t-kpi") as HTMLElement;
		await ready(kpi, "error");
		expect(textOf(kpi)).toContain("The dataset deals is gone");
	});
});
